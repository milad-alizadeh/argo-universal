"""Optional local JSON Lines adapter. One writer per live host, no socket."""
import collections, ctypes, os, hashlib
import json
import pathlib
import queue
import re
import subprocess
import sys
import threading
import time

clock = time.perf_counter
events = queue.Queue()
logs = collections.deque(maxlen=16384 if os.getenv("PROBE_MATCHED_NAV")=="1" or os.getenv("PROBE_MOTION_TRACE")=="1" or os.getenv("PROBE_KEYS")=="1" else 4096 if os.environ.get('ARENA_LAYOUT') or os.environ.get('PAIR_RUN') else 1024)
errors = collections.deque(maxlen=400)
generation = 0
nodes, targets = {}, {}
history = {}
host = None
paint_us = 0
scene_state = "active"
search_input = os.getenv('PROBE_SEARCH_INPUT')=='1' and os.getenv('ARENA_LAYOUT')=='1'
android_state = os.environ.get('PROBE_ANDROID_STATE') == '1'
window_focus = 'focus'
warnings = 0
motion_event = None
modal_event = None
font_scale_result = None


def receive(stream):
    rows, hits = [], {}
    for line in stream:
        kind, *data = line.rstrip('\n').split('\t')
        if kind == 'node':
            rows.append(data)
        elif kind == 'accepted':
            events.put(('accepted', time.perf_counter_ns()))
        elif kind == 'hit':
            hits[data[0]] = float(data[1])
        elif kind == 'paint':
            events.put(('frame', (rows, hits, *map(int, data))))
            rows, hits = [], {}
        else:
            events.put((kind, data))
    events.put(('error', ['host closed']))


def diagnostics(stream):
    for line in stream:
        (logs if line.startswith(('source ', 'timing ', 'scratch ', 'surface ', 'adapter ')) else errors).append(line.strip())
        if os.getenv('PROBE_ERROR_FILE') and not line.startswith('timing '):
            open(os.environ['PROBE_ERROR_FILE'], 'a').write(line)


def slug(label):
    return re.sub('[^a-z0-9]+', '-', label.lower()).strip('-')


def tree(rows, hits):
    # Parent = screen; child IDs use semantic roles and app labels, never indices.
    result, actions = {}, {}
    section = 'screen'
    for role, *props in rows:
        if role=='scene':
            key,item='screen',['screen','BandCapsule']
        elif role=='glass':
            result['theme']=['theme',props[2]]
            key,item='glass',['glass',*props]
        elif role=='stripe':
            key,item='stripe.'+props[0],['stripe',props[2]]
        elif role=='effectButton':
            token,label=props
            key,item='reverse',['button',label,'secondary',hits[token]]
            actions[key]=token
        elif role == 'title':
            key, item = 'screen', ['screen', props[0]]
        elif role == 'androidStack':
            # The title the shown screen's own Android header draws; a hidden header names no screen.
            if not props[0]:
                continue
            key, item = 'screen', ['screen', props[0]]
        elif role == 'composeTree':
            # Compose's merged semantics nodes: label, then value, as TalkBack reads a row.
            nodes = json.loads(props[0])
            marks = [node for node in nodes if not node['texts'] and node['selected'] is not None]
            for node in nodes:
                if not node['texts']:
                    continue
                label, value = (node['texts'] + ['', ''])[:2]
                if node['role']=='Ime':
                    result['keyboardInset']=['keyboardInset',value]
                    if 'motion' in node:
                        result['imeMotion']=['imeMotion',node['motion']]
                    continue
                left, top, right, bottom = node['bounds']
                if right<=left or bottom<=top:
                    continue
                if node['role']=='Label':
                    # Passive Compose text, never a click target.
                    result['label.'+str(node['tag'])]=['label',label]
                    continue
                if node['role'] == 'Back':
                    # The Android toolbar's own Back button.
                    result['back'] = ['back', label]
                    actions['back'] = f'compose {(left + right) // 2} {(top + bottom) // 2}'
                    continue
                # A choice is a labelled row around its own unlabelled radio button.
                mark = next((m for m in marks if left <= m['bounds'][0] and m['bounds'][2] <= right
                             and top <= m['bounds'][1] and m['bounds'][3] <= bottom), None)
                kind = {'Switch': 'switch', 'Input': 'input', 'Test': 'test', 'Link': 'link', 'Outside': 'window'}.get(node['role'], 'radio' if mark else 'button')
                key = kind + '.' + slug(label)
                if key in result:
                    raise ValueError('ambiguous node ' + key)
                state = {'switch': node['state'] == 'On', 'radio': mark and mark['selected']}.get(kind)
                result[key] = [kind, label, value if state is None else str(state).lower(), top]
                if kind == 'input':
                    result[key].append('focused' if node['state'] == 'Focused' else 'idle')
                if node['enabled']:
                    actions[key] = f'compose {(left + right) // 2} {(top + bottom) // 2}'
            continue
        elif role=='ExpoPicker':
            token,label,value,_,slots,_=props
            key = 'picker.' + slug(label)
            section = key
            item = ['picker',label,value,hits.get(token),json.loads(slots)['options']]
            if token in hits: actions[key]=token
        elif role in ('button', 'Picker', 'Switch'):
            token, label, value = props[:3]
            if value=='disclosure' and token!='-1': token='swift-'+token
            key = role.lower() + '.' + slug(label)
            section = key
            item = [role.lower(), label, value]
            if token in hits:
                item.append(hits[token])
                actions[key] = token
            else:
                item.append(None)
        elif role == 'back' and 'headerBack' in hits:
            key,item='back',['back',props[0]]
            actions[key]='headerBack'
        elif role == 'code':
            key, item = 'code', ['input', props[5], props[2], int(props[3]), props[4]]
        elif role == 'search':
            key,item='search',['input',props[1],props[2]]
        elif role == 'address':
            key, item = 'address', ['input', props[0], props[2], *props[3:]]
            section = key
        elif role == 'bottom':
            continue
        else:
            key = section + '.footer' if role == 'footer' else role
            item = [role, *props]
        if key in result:
            raise ValueError('ambiguous node ' + key)
        result[key] = item
    if 'code' in result and 'address' in result:
        address = result['address']
        focus = 'address' if len(address)==3 or address[3]=='focused' else 'none'
        if result['code'][3]>=0:
            focus = 'changing' if len(address)>3 and focus=='address' else 'code'
        result['focus'] = ['focus',focus]
    return result, actions


def next_event(timeout):
    global nodes, targets, generation, paint_us, scene_state
    if timeout < 0:
        raise ValueError('condition timeout')
    try:
        kind, data = events.get(timeout=timeout)
    except queue.Empty:
        raise ValueError('condition timeout') from None
    global motion_event, modal_event, font_scale_result
    if kind=="fontScaleResult": font_scale_result=json.loads(data[0])
    if kind=="modalClose": modal_event=data
    if kind=='motion': motion_event=data
    global warnings, window_focus
    global selection, accessible, keyboard, ime_result
    if kind=="imeState": ime_result=list(map(int,data))
    if kind == "keyboard": keyboard=json.loads(data[0])
    if kind == 'accessibility':
        accessible = json.loads(data[0])
    if kind == 'selection':
        selection = list(map(int, data))
    if kind == 'warning':
        if int(data[0]) != warnings + 1 or data[1] != scene_state:
            raise ValueError('invalid memory warning callback')
        warnings += 1
    if kind == 'lifecycle':
        scene_state = data[0]
        if android_state:
            window_focus = data[1]
    if kind == 'accepted':
        acknowledgements.append(data)
    if kind == 'error':
        raise ValueError(data[0])
    if kind == 'frame':
        rows, hits, generation, _, paint_us = data
        nodes, targets = tree(rows, hits)
        history[generation] = nodes
        if len(history) > 32:
            del history[min(history)]
    return kind


def matches(condition):
    if 'transition' in nodes or 'editorPending' in nodes: return False
    if 'all' in condition: return all(matches(c) for c in condition['all'])
    if 'visibleLabel' in condition:
        return any(item[:2]==['label',condition['visibleLabel']] for item in nodes.values())
    # A page without a title has no screen node to wait for.
    if not condition: return True
    key = condition.get('id', 'screen')
    node = nodes.get(key)
    if not node or (condition.get('enabled') and key not in targets):
        return False
    if 'contains' in condition and not any(condition['contains'] in v for v in node if isinstance(v,str)):
        return False
    value = node[2] if node[0] in ('input','switch','picker','radio','test') else node[1]
    return 'value' not in condition or value == condition['value']


def settle(condition, after, deadline):
    while generation <= after or not matches(condition):
        next_event(deadline - clock())


def send(line):
    host.stdin.write(f'{generation} {line}\n')
    host.stdin.flush()


def change_visibility(op,deadline):
    # A keyboard or focus commit can arrive between draining frames and a switch.
    # Rust rejects a stale stamp before changing visibility. Only that rejection
    # is safe to retry, and only after consuming a newer stable frame.
    while True:
        previous=generation
        accepted=len(acknowledgements)
        send(op)
        try:
            while next_event(deadline-clock())!='lifecycle':
                pass
            return previous
        except ValueError as exc:
            if (str(exc)!='stale frame' or len(acknowledgements)!=accepted or
                    generation<=previous or 'transition' in nodes or
                    (op=='foreground')!=(scene_state=='background')):
                raise
            logs.append(f'source visibility retry {op} {previous} {generation}')


def read_selection(deadline, latest=False):
    if latest:
        host.stdin.write('latest selection\n')
        host.stdin.flush()
    else:
        send('selection')
    while next_event(deadline-clock()) != 'selection':
        pass
    return selection


def edit_query(r, deadline):
    start, size, text = r['start'], r['length'], r['text']
    if type(start) != int or type(size) != int or min(start, size) < 0:
        raise ValueError('invalid UTF-16 range')
    if not isinstance(text, str) or len(text) > 120 or not text.replace('\u200d','').isprintable():
        raise ValueError('unsupported replacement')
    old = nodes['search'][2]
    raw = old.encode('utf-16-le')
    if 2*(start+size) > len(raw):
        raise ValueError('range outside text')
    try:
        left = raw[:2*start].decode('utf-16-le')
        right = raw[2*(start+size):].decode('utf-16-le')
    except UnicodeDecodeError:
        raise ValueError('split surrogate pair') from None
    expected = left + text + right
    if expected == old or len(expected.encode('utf-16-le')) > 240:
        raise ValueError('unchanged or oversized query')
    send(f'edit {start} {size} {text}')
    settle({'id':'search','value':expected}, generation, deadline)
    settle(r.get('until', {}), 0, deadline)


ime_ops=('imeState','setComposingText','commitText','finishComposingText','keyPress')

def input_connection(r,deadline):
    if not (android_state and search_input and os.getenv('PROBE_ANDROID_IME')=='1' and os.getenv('PROBE_LAYOUTLIB')=='1'):
        raise ValueError('Android input connection unavailable')
    if r.get('target')!='search' or nodes.get('focus')!=['focus','search'] or 'transition' in nodes:
        raise ValueError('Search has no focus')
    if r.get('at',generation)!=generation: raise ValueError('stale frame')
    if window_focus!='focus': raise ValueError('window has no focus')
    def native(code,text=''):
        if code==0:
            host.stdin.write('latest imeInput 0\n')
            host.stdin.flush()
        else:
            send(f'imeInput {code} {text}')
        while next_event(deadline-clock())!='imeState': pass
        return ime_result
    start,end,caret,size,_=native(0)
    if r.get('at',generation)!=generation: raise ValueError('stale frame')
    op=r['op']
    if op!='imeState':
        raw=nodes['search'][2].encode('utf-16-le')
        text=r.get('text','')
        if op=='keyPress':
            if os.getenv('PROBE_ANDROID_NAVIGATION')!='1': raise ValueError('Android keyboard unavailable')
            if start>=0: raise ValueError('active composition')
            if not isinstance(text,str) or (text not in ('Backspace','ArrowLeft','ArrowRight') and
                    (len(text)!=1 or text not in 'abcdefghijklmnopqrstuvwxyz0123456789')):
                raise ValueError('unsupported Android key')
        if op=='keyPress' and text in ('ArrowLeft','ArrowRight'):
            if not size and caret==(0 if text=='ArrowLeft' else len(raw)//2):
                raise ValueError('no adjacent text')
            expected=raw
        elif op=='keyPress' and text=='Backspace':
            if not (caret or size): raise ValueError('no preceding text')
            # Use the Android cursor after deletion for multi-unit characters.
            right=caret+size
            expected=None
        elif op=='finishComposingText':
            if text or start<0: raise ValueError('no active composition')
            expected=raw
        else:
            if not isinstance(text,str) or not text or not text.replace('\u200d','').isprintable():
                raise ValueError('invalid input text')
            left,right=(start,end) if start>=0 else (caret,caret+size)
            expected=raw[:2*left]+text.encode('utf-16-le')+raw[2*right:]
            if len(expected)>240: raise ValueError('oversized query')
        before=generation
        start,end,caret,size,changed=native(ime_ops.index(op),text)
        if expected is None:
            if size or not 0<=caret<right: raise ValueError('unexpected Android deletion')
            expected=raw[:2*caret]+raw[2*right:]
        if changed==2:
            while next_event(deadline-clock())!='rangeReady': pass
        if (changed==1)!=(expected!=raw): raise ValueError('unexpected Android text mutation')
        if changed==1: settle({'id':'search','value':expected.decode('utf-16-le')},before,deadline)
        settle(r.get('until',{}),0,deadline)
        actual=native(0)
        if actual[:4]!=[start,end,caret,size]: raise ValueError('composition changed during commit')
    return dict(composing=None if start<0 else [start,end-start],selection=[caret,size])

def android_icon(key):
    return search_input and os.getenv('PROBE_LAYOUTLIB')=='1' and key=='button.searchbox-crossbutton'


def latest(line):
    host.stdin.write(f'latest {line}\n')
    host.stdin.flush()


def type_compose(request, key, text, deadline):
    # A keyboard on the focused Android view: one commit per character, each settled before the next.
    if key not in targets:
        raise ValueError('disabled input')
    if not isinstance(text, str) or len(text) > 120 or not text.isprintable():
        raise ValueError('unsupported text')
    if 'replace' in request:
        # Android InputConnection offsets are UTF-16 units. Refuse a split surrogate.
        span=request['replace']
        if nodes[key][4]!='focused': raise ValueError('unfocused input')
        offsets={0}
        offset=0
        for character in nodes[key][2]:
            offset+=2 if ord(character)>0xffff else 1
            offsets.add(offset)
        if (not isinstance(span,list) or len(span)!=2 or
                any(type(n)!=int or n not in offsets for n in span) or span[0]>span[1] or
                (span[0]==span[1] and not text)):
            raise ValueError('invalid replacement range')
        before=generation
        send(f'composeEdit {span[0]} {span[1]} {text}')
        settle(request.get('until',{'id':key}),before,deadline)
        return
    if nodes[key][4] != 'focused':
        send('composeTap ' + targets[key][8:])
        while nodes[key][4] != 'focused':
            next_event(deadline - clock())
    for character in text:
        before = generation
        # A key goes to whatever holds focus, whichever frame is on screen.
        latest('composeType ' + character)
        settle({'id': key}, before, deadline)
    if request.get('enter'):
        latest('composeEnter')
    settle(request.get('until', {}), 0, deadline)


def tap_compose(request, key, deadline):
    # React may commit again just after the frame a tap was aimed at. Rust refuses that tap
    # before Android sees it, so unless the caller pinned a frame, aim at the newer one.
    while True:
        if key not in targets:
            raise ValueError('unknown or disabled target')
        previous, accepted = generation, len(acknowledgements)
        send('composeTap ' + targets[key][8:])
        try:
            return settle(request.get('until', {}), previous, deadline)
        except ValueError as exc:
            if (str(exc) != 'stale frame' or 'at' in request
                    or len(acknowledgements) != accepted or generation <= previous):
                raise
            logs.append(f'source tap retry {key} {previous} {generation}')


def act(request, deadline):
    key = request['target']
    if request.get('at', generation) != generation:
        raise ValueError('stale frame')
    if 'transition' in nodes: raise ValueError('navigation transition in progress')
    if request['op'] in ('focus','type') and key in ('code','address') and 'focus' in nodes:
        if nodes['code'][4] != 'enabled':
            raise ValueError('pair form disabled')
        if nodes['focus'][1] != key:
            send('focus ' + key)
            settle({'id':'focus','value':key},generation,deadline)
        if request['op']=='focus':
            return
    if request['op']=='focus':
        raise ValueError('unsupported focus target')
    if request['op']=='choose':
        if targets.get(key)!='nativePicker': raise ValueError('no native picker')
        options=nodes[key][4]
        index=next((i for i,o in enumerate(options) if o['tag']==request['value']),None)
        if index is None: raise ValueError('unknown selection tag')
        expected=options[index]['label']
        if expected!=nodes[key][2]:
            send('choose '+str(index))
            settle({'id':key,'value':expected},generation,deadline)
        return
    if request['op'] == 'tap':
        if targets.get(key)=='nativePicker': raise ValueError('use choose with a selection tag')
        if key not in targets:
            raise ValueError('unknown or disabled target')
        command='iconUp' if android_icon(key) else 'tap'
        args=targets[key]
        if args.startswith('compose '):
            return tap_compose(request, key, deadline)
        if 'pointPx' in request:
            point=request['pointPx']
            if command!='tap' or not android_state or os.getenv('ARENA_LAYOUT')!='1' or os.getenv('PROBE_ANDROID_NAVIGATION')!='1':
                raise ValueError('Android navigation lane required')
            if not isinstance(point,list) or len(point)!=2 or not all(type(v)==int and 0<=v<n for v,n in zip(point,[786,1704 if os.getenv("PROBE_COMPOSE")=="1" else 1520])):
                raise ValueError('invalid Android position')
            args+=f' {point[0]} {point[1]}'
        send(command+' '+args)
        settle(request.get('until', {}), generation, deadline)
        return
    text = request['text']
    if key not in nodes:
        raise ValueError('missing input')
    if key.startswith('input.'):
        return type_compose(request, key, text, deadline)
    if key == 'code' and re.fullmatch('[0-9]{1,6}', text) and len(nodes[key][2]+text)<=6:
        for digit in text:
            expected = nodes[key][2] + digit
            send('digit ' + digit)
            settle({'id':key,'value':expected}, generation, deadline)
    elif key in ('search','address') and re.fullmatch('[a-zA-Z0-9.:-]{1,120}', text):
        if nodes[key][2] != text:
            send('address ' + text)
            settle({'id':key,'value':text}, generation, deadline)
    else:
        raise ValueError('unsupported field or text')
    settle(request.get('until', {}), 0, deadline)


def keyboard_state(deadline):
    # RN keyboard listeners can commit another frame ahead of this read.
    host.stdin.write('latest keyboard inspect\n')
    host.stdin.flush()
    while next_event(deadline-clock())!='keyboard': pass
    return keyboard


held=None

def finish_pointer(phase,deadline):
    global held
    send(f'iconEdge {phase} {held[1]}')
    while (result:=next_event(deadline-clock())) not in ('pressed','suppressed'): pass
    held=None
    if phase==3 and result!='suppressed': raise ValueError('cancel fired a press')
    return result=='pressed'

def capture_path(name):
    suffix = f'-{host.pid}' if os.getenv('PROBE_PRIVATE_CAPTURE')=='1' else ''
    return str(pathlib.Path(f'.local/{name}{suffix}.png').resolve())


def dispatch(r):
    global host,held
    op = r['op']
    limit = 30 if op == 'launch' else 10
    deadline = clock()+min(limit, max(.001, r.get('timeout_ms',3000)/1000))
    if op=='screenshot' and os.getenv('PROBE_NATIVE_WINDOW_ONLY')=='1' and os.getenv('PROBE_COMPOSE')=='1':
        if r.get('source','composeWindow')!='composeWindow':
            raise ValueError('only the Android Activity window is rendered')
        r['source']='composeWindow'
    if op == 'logs':
        return {'logs':list(logs),'errors':list(errors)}
    if op == 'launch':
        if host:
            raise ValueError('already running')
        host = subprocess.Popen(['.local/arena-host' if os.environ.get('ARENA_LAYOUT') else '.local/host','--agent'],stdin=subprocess.PIPE,
                                stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True,bufsize=1)
        for fn,stream in [(receive,host.stdout),(diagnostics,host.stderr)]:
            threading.Thread(target=fn,args=(stream,),daemon=True).start()
    elif not host:
        raise ValueError('launch first')
    elif host.poll() is not None:
        raise ValueError('host closed')
    while not events.empty():
        next_event(0)
    before = r.get('since',generation if op in ('tap','type') else None)
    if op == 'memoryWarning':
        if android_state:
            raise ValueError('iOS notification unavailable')
        if not (os.environ.get('PAIR_RUN') or os.environ.get('ARENA_NORMAL') == '1'):
            raise ValueError('unsupported lifecycle')
        send(op)
        while next_event(deadline-clock()) != 'warning':
            pass
        return {'state':scene_state,'warnings':warnings,'frame':generation}
    if scene_state == 'background' and op not in ('foreground','systemAppearance','inspect') and not (android_state and op=='reduceMotion'):
        raise ValueError('app is backgrounded')
    if nodes.get('permission',[None,None])[1]=='prompt' and op not in ('logs','inspect','decision','wait','screenshot'):
        raise ValueError('camera decision pending')
    if held and op not in ('inspect','screenshot','touchUp','cancelTouch','background','windowFocus'):
        raise ValueError('pointer already down')
    if op == 'windowFocus':
        if not android_state or type(r.get('focused')) is not bool or 'transition' in nodes:
            raise ValueError('unsupported window focus')
        expected = 'focus' if r['focused'] else 'blur'
        if window_focus != expected:
            if held and expected=='blur': finish_pointer(3,deadline)
            change_visibility(expected,deadline)
        if window_focus != expected or scene_state!='active':
            raise ValueError('window focus mismatch')
        return dict(state=scene_state,focused=window_focus=='focus',frame=generation)
    if android_state and window_focus=='blur' and op in ('touchDown','touchUp','cancelTouch','moveTouch','hardwareBack','escape','activate','tap','type','focus','choose','fieldTouch','selectRange','edit','back','push','dismissKeyboard','restoreKeyboard','return'):
        raise ValueError('window has no focus')
    if search_input and op in ('type','edit','fieldTouch','selectRange','selection') and nodes.get('focus')!=['focus','search']:
        raise ValueError('Search has no focus')
    if op=='fontScale':
        if not android_state or os.getenv('PROBE_ARGO_ACTIVITY')!='1' or os.getenv('ARENA_LAYOUT'):
            raise ValueError('Argo Activity unavailable')
        if window_focus!='focus' or 'transition' in nodes: raise ValueError('window has no focus')
        if r.get('at')!=generation: raise ValueError('stale frame')
        value=r.get('value')
        if type(value) not in (int,float) or not 0.85<=value<=2: raise ValueError('invalid Activity scale')
        send('fontScale '+str(value))
        while next_event(deadline-clock())!='fontScaleResult': pass
        return dict(frame=generation,**font_scale_result)
    if op=='imeStep':
        if not android_state or os.getenv('PROBE_IME_MOTION')!='1' or 'imeMotion' not in nodes:
            raise ValueError('no IME animation')
        if window_focus!='focus': raise ValueError('window has no focus')
        if r.get('at')!=generation: raise ValueError('stale frame')
        previous=nodes['imeMotion']
        if previous[1].endswith('-end'): raise ValueError('no IME animation')
        send('imeStep')
        while nodes.get('imeMotion')==previous:
            next_event(deadline-clock())
    elif op in ime_ops:
        ime_info=input_connection(r,deadline)
    elif op in ('background','foreground'):
        if op=='background':
            paired=os.environ.get('PAIR_RUN') and ('button.composer' in targets or 'picker.auto-compact' in nodes or (os.getenv('PROBE_COMPOSE')=='1' and 'button.auto-compact' in targets))
            guest=os.environ.get('ARENA_LAYOUT') and os.environ.get('ARENA_NORMAL')=='1'
            scanner=os.getenv('PROBE_FIRST_SCREEN')=='1' and os.getenv('PROBE_PERMISSION_SERVICE')=='1' and 'permission' in nodes
            typing=os.getenv('PROBE_FIRST_SCREEN')=='1' and os.getenv('PROBE_EXPO_ADDRESS')=='1' and 'code' in nodes
            if not (paired or guest or scanner or typing):
                raise ValueError('unsupported lifecycle')
        if 'transition' in nodes or (op=='foreground') != (scene_state=='background'):
            raise ValueError('invalid transition')
        if held and op=='background': finish_pointer(3,deadline)
        previous=change_visibility(op,deadline)
        if op=='background' and scene_state=='background':
            return {'state':scene_state,'frame':generation}
        if op!='foreground' or scene_state!='active':
            raise ValueError('lifecycle did not settle')
        settle(r.get('until',{}),previous,deadline)
    elif op=='hardwareBack':
        if not android_state or scene_state!='active' or 'transition' in nodes:
            raise ValueError('Android Back unavailable')
        if r.get('at')!=generation: raise ValueError('stale frame')
        condition=r.get('until',{})
        if search_input and 'search' in nodes:
            if r.get('cancel'): raise ValueError('Activity Back unavailable')
            if os.getenv('PROBE_ANDROID_IME')!='1': raise ValueError('Android IME unavailable')
            visible=keyboard_state(deadline)['reportedVisible']
            if generation!=r['at']: raise ValueError('stale frame')
            if not visible:
                if 'modal' not in nodes: raise ValueError('missing dialog')
                tag=nodes['modal'][1]
                send('modalBack '+tag)
                while next_event(deadline-clock())!='modalClose': pass
                if modal_event[0]!=tag: raise ValueError('wrong dialog')
                listener=modal_event[1]=='1'
                if listener: settle(condition,r['at'],deadline)
                return dict(frame=generation,consumer='dialog',handled=True,listener=listener,
                            conditionMet=matches(condition),tree=nodes)
            if condition!={'id':'keyboardInset','value':'0'}:
                raise ValueError('expected keyboard dismissal')
            send('imeBack')
            while next_event(deadline-clock())!='keyboard': pass
            if keyboard['reportedVisible'] or keyboard['focus']!='search':
                raise ValueError('IME dismissal mismatch')
            settle(condition,generation-1,deadline)
            return dict(frame=generation,handled=True,consumer='ime',keyboard=keyboard,tree=nodes)
        if r.get('cancel'):
            if r['cancel'] is not True or condition: raise ValueError('invalid Back cancellation')
            send('cancelActivityBack')
            while next_event(deadline-clock())!='backCancelled': pass
            return dict(frame=generation,consumer='activity',cancelled=True,handled=False,defaultInvoked=False,tree=nodes)
        if not condition.get('id'): raise ValueError('missing Back destination')
        previous=generation
        send('hardwareBack')
        while generation<=previous or not matches(condition):
            event=next_event(deadline-clock())
            if event in ('moveTaskToBack','defaultBack'):
                return dict(frame=generation,handled=False,defaultInvoked=True,
                            moveTaskToBack=event=='moveTaskToBack')
    elif op in ('launch','wait'):
        settle(r.get('until',{}),r.get('after',0),deadline)
    elif op in ('tap','type','choose','focus'):
        act(r,deadline)
    elif op=='reduceTransparency':
        if os.getenv('GLASS_SCENE')!='1' or 'glass' not in nodes:
            raise ValueError('transparency unavailable')
        if r.get('at')!=generation: raise ValueError('stale frame')
        if type(r.get('enabled')) is not bool: raise ValueError('invalid transparency setting')
        expected='none' if r['enabled'] else 'regular'
        changed=nodes['glass'][1]!=expected
        send('reduceTransparency '+str(r['enabled']).lower())
        if changed:
            settle({'id':'glass','value':expected},generation,deadline)
        else:
            while next_event(deadline-clock())!='suppressed': pass
    elif op=='reduceMotion':
        supported=os.getenv('PAIR_RUN') or (android_state and os.getenv('ARENA_NORMAL')=='1')
        if not supported or os.getenv('PROBE_FIRST_SCREEN')=='1' or 'transition' in nodes:
            raise ValueError('motion unavailable')
        if r.get('at')!=generation: raise ValueError('stale frame')
        if type(r.get('enabled')) is not bool: raise ValueError('invalid motion setting')
        value=str(r['enabled']).lower()
        send(('androidMotion ' if android_state else 'reduceMotion ')+value)
        while next_event(deadline-clock())!='motion': pass
        if scene_state=='background':
            return dict(frame=generation,enabled=motion_event[0]=='true',deferred=motion_event[0]!=value,changed=False)
        if motion_event[0]!=value: raise ValueError('motion mismatch')
        return dict(frame=generation,enabled=r['enabled'],changed=motion_event[1]=='1')
    elif op=='systemAppearance':
        if not os.getenv('PROBE_APPEARANCE') or 'colorScheme' not in nodes or 'transition' in nodes:
            raise ValueError('appearance unavailable')
        if r.get('at')!=generation: raise ValueError('stale frame')
        value=r.get('value')
        if value not in ('light','dark'): raise ValueError('invalid system style')
        choice='system' if os.environ.get('ARENA_LAYOUT') else nodes['appearance'][1]
        expected=value if choice=='system' else choice
        changed=nodes['colorScheme'][1]!=expected
        send('systemAppearance '+value)
        if changed:
            settle({'id':'colorScheme','value':expected},generation,deadline)
        else:
            while next_event(deadline-clock())!='suppressed': pass
    elif op in ('touchDown','touchUp') or (held and op=='cancelTouch'):
        target=r.get('target')
        if not android_icon(target) or target not in targets or 'transition' in nodes:
            raise ValueError('touch unavailable')
        if r.get('at')!=generation: raise ValueError('stale frame')
        if op=='touchDown':
            send('iconEdge 1 '+targets[target])
            while next_event(deadline-clock())!='held': pass
            held=(target,targets[target])
        else:
            if held!=(target,targets[target]): raise ValueError('no matching pointer')
            pressed=finish_pointer(2 if op=='touchUp' else 3,deadline)
            if pressed: settle(r.get('until',{}),r['at'],deadline)
    elif op=='cancelTouch' and android_icon(r.get('target')):
        if r.get('at')!=generation: raise ValueError('stale frame')
        if r['target'] not in targets or 'transition' in nodes: raise ValueError('touch unavailable')
        send('iconCancel '+targets[r['target']])
        while next_event(deadline-clock())!='suppressed': pass
    elif op in ('cancelTouch','moveTouch'):
        nav_cancel=op=='cancelTouch' and os.getenv('PROBE_ANDROID_NAVIGATION')=='1' and os.getenv('ARENA_LAYOUT')=='1'
        if not nav_cancel and not android_icon(r.get('target')) and (android_state or os.getenv('PROBE_TOUCH')!='1' or not os.getenv('ARENA_LAYOUT')):
            raise ValueError('touch unavailable')
        if r.get('at')!=generation: raise ValueError('stale frame')
        target=r.get('target')
        if target not in targets or 'transition' in nodes: raise ValueError('touch unavailable')
        args=[op,targets[target]]
        if op=='moveTouch':
            points=r.get('offsets')
            if not isinstance(points,list) or not 1<=len(points)<=32:
                raise ValueError('invalid touch offsets')
            for pair in points:
                if not isinstance(pair,list) or len(pair)!=2 or not all(type(v) in (int,float) and -760<=v<=760 for v in pair):
                    raise ValueError('invalid touch offsets')
                args.extend(map(str,pair))
        send(' '.join(args))
        while (outcome:=next_event(deadline-clock())) not in ('suppressed','pressed'): pass
        if outcome=='pressed':
            settle(r.get('until',{}),r['at'],deadline)
        elif generation!=r['at']:
            raise ValueError('unexpected commit')
    elif op in ('accessibility','activate','escape'):
        if op=='escape' and (android_state or not os.environ.get('ARENA_LAYOUT')):
            raise ValueError('unsupported accessibility surface')
        paired = os.environ.get('PAIR_RUN') and ('button.composer' in targets or 'picker.auto-compact' in nodes)
        if not paired and not (os.environ.get('ARENA_LAYOUT') and os.environ.get('ARENA_NORMAL')=='1'):
            raise ValueError('unsupported accessibility surface')
        if 'transition' in nodes:
            raise ValueError('navigation transition in progress')
        frame = generation
        command='accessibility'
        if r.get('target')=='androidControls' and op in ('activate','accessibility'):
            if not android_state or os.getenv('ARENA_LAYOUT')!='1' or os.getenv('PROBE_ANDROID_NAVIGATION')!='1':
                raise ValueError('Android controls unavailable')
            command='controlNodes'
        if op=='accessibility' and r.get('target')=='androidLabels':
            if os.getenv('ARENA_LAYOUT')!='1' or os.getenv('PROBE_ANDROID_NAVIGATION')!='1':
                raise ValueError('Android labels unavailable')
            command='labelNodes'
        if op=='accessibility' and r.get('target')=='search':
            if not search_input or os.getenv('PROBE_LAYOUTLIB')!='1' or 'search' not in nodes:
                raise ValueError('Android field unavailable')
            command='fieldNode'
        if op == 'accessibility' and 'at' not in r:
            host.stdin.write('latest '+command+'\n')
            host.stdin.flush()
        else:
            if r.get('at') != frame: raise ValueError('stale frame')
            send(command)
        while next_event(deadline-clock()) != 'accessibility':
            pass
        if 'at' in r and generation != frame:
            raise ValueError('stale frame')
        if op == 'accessibility':
            if 'transition' in nodes: raise ValueError('navigation transition in progress')
            return {'frame':generation,'elements':accessible}
        field = 'id' if op=='escape' else 'label'
        label = r.get('target' if op=='escape' else 'label')
        indices = [i for i,e in enumerate(accessible) if label and e[field]==label]
        if len(indices) != 1:
            raise ValueError('missing or ambiguous accessible name')
        index = indices[0]
        capability='escape' if op=='escape' else 'press'
        if not accessible[index][capability]:
            raise ValueError('accessibility '+capability+' unavailable')
        if command=='controlNodes':
            if not accessible[index]['visible'] or not accessible[index]['enabled']:
                raise ValueError('Android click unavailable')
            send('androidClick '+str(accessible[index]['tag']))
        else:
            send(op+' '+str(index))
        settle(r.get('until', {}), frame, deadline)
    elif op in ('edit','fieldTouch','selectRange','selection'):
        address_read=op=='selection' and r.get('target')=='address' and os.getenv('PROBE_EXPO_ADDRESS')=='1' and nodes.get('focus')==['focus','address']
        if not address_read and (r.get('target')!='search' or 'search' not in nodes or 'transition' in nodes):
            raise ValueError('requires mounted search input')
        if r.get('at', generation) != generation:
            raise ValueError('stale frame')
        if op=='fieldTouch':
            if not search_input or os.getenv('PROBE_LAYOUTLIB')!='1':
                raise ValueError('Android field unavailable')
            x,y=r.get('xPx'),r.get('yPx')
            if type(x)!=int or type(y)!=int or not (0<=x<786 and 0<=y<1520):
                raise ValueError('invalid screen coordinates')
            if type(r.get('cancel',False))!=bool: raise ValueError('invalid cancel flag')
            command='fieldCancel' if r.get('cancel') else 'fieldTouch'
            send(f'{command} {x} {y}')
            while next_event(deadline-clock())!='rangeReady':
                pass
        if op=='selectRange':
            if not search_input or os.getenv('PROBE_ANDROID_IME')!='1':
                raise ValueError('selection unavailable')
            start,size=r['start'],r['length']
            if type(start)!=int or type(size)!=int or min(start,size)<0:
                raise ValueError('invalid UTF-16 range')
            if start+size>len(nodes['search'][2].encode('utf-16-le'))//2:
                raise ValueError('range outside text')
            via=r.get('via','editor')
            if via not in ('editor','accessibility'): raise ValueError('unsupported selection driver')
            if via=='accessibility' and os.getenv('PROBE_LAYOUTLIB')!='1':
                raise ValueError('Android field unavailable')
            command='axSelect' if via=='accessibility' else 'selectRange'
            send(f'{command} {start} {size}')
            while next_event(deadline-clock())!='rangeReady':
                pass
        if op == 'edit':
            edit_query(r, deadline)
        # A successful edit may queue more Fabric commits before its readback.
        caret = read_selection(deadline, latest=op!='selection' or 'at' not in r)
        if op=='selectRange' and caret!=[start,size]:
            raise ValueError('native selection mismatch')
        if nodes.get('focus')!=['focus',r['target']]:
            raise ValueError('editor focus changed')
    elif op in ('keyboard','dismissKeyboard','restoreKeyboard'):
        if not search_input and os.getenv('PROBE_EXPO_ADDRESS')!='1': raise ValueError('keyboard unavailable')
        if r.get('at',generation)!=generation: raise ValueError('stale frame')
        owner=keyboard_state(deadline)
        if r.get('at',generation)!=generation: raise ValueError('stale frame')
        if op=='keyboard': return dict(frame=generation,**owner)
        if owner['focus']!=nodes.get('focus',[None,None])[1]:
            raise ValueError('keyboard focus mismatch')
        if op=='dismissKeyboard':
            if keyboard['focus']=='none': raise ValueError('no focused input')
            send('keyboard dismiss')
            settle({'id':'focus','value':'none'},generation,deadline)
        else:
            target='search' if search_input else 'address'
            if owner['focus']!='none' or not owner['registered'][target]:
                raise ValueError('cannot restore '+target)
            send('keyboard restore')
            settle({'id':'focus','value':target},generation,deadline)
        settle(r.get('until',{}),0,deadline)
    elif op=='return':
        if r.get('at',generation)!=generation: raise ValueError('stale frame')
        if (os.getenv('PROBE_EXPO_ADDRESS')!='1' or r.get('target')!='address'
                or nodes.get('focus')!=['focus','address']):
            raise ValueError('requires focused Expo Address')
        send('returnAddress')
        while next_event(deadline-clock())!='returned':
            pass
    elif op=='incomingURL':
        if r.get('url')!='argo:///settings/composer': raise ValueError('unsupported local URL')
        if not os.getenv('PAIR_RUN') or scene_state!='active' or 'button.composer' not in targets or 'transition' in nodes:
            raise ValueError('requires paired Settings')
        if r.get('at')!=generation: raise ValueError('stale frame')
        send('incomingComposer')
        settle({'all':[{'id':'screen','value':'Composer'},{'id':'back'},{'id':'picker.auto-compact','enabled':True}]},generation,deadline)
    elif op=='back':
        action=targets.get('back','')
        if not (action=='headerBack' or action.startswith('compose ')) or 'transition' in nodes: raise ValueError('no available Back action')
        if r.get('at',generation)!=generation: raise ValueError('stale frame')
        if action.startswith('compose '): tap_compose(r,'back',deadline)
        else:
            send('tap headerBack')
            settle(r.get('until',{}), generation, deadline)
    elif op=='push' and r['target']=='language' and os.environ.get('ARENA_NORMAL')=='1':
        if 'button.homescreen-searchboxbutton' not in targets:
            raise ValueError('Home required')
        send('push language')
        settle(r.get('until',{}),generation,deadline)
    elif op=='fixture':
        if r['target'] not in ('qr','rotated','blank','failed') or 'camera' not in nodes:
            raise ValueError('requires active camera fixture')
        send('fixture '+r['target'])
        initial=generation
        suppressed=False
        while generation==initial:
            if next_event(deadline-clock())=='suppressed':
                suppressed=True
                break
        settle(r.get('until',{}),initial-int(suppressed),deadline)
    elif op=='decision':
        state=nodes.get('permission',[None,None])[1]
        value=r.get('value')
        if not ((state=='prompt' and value in ('grant','deny','block')) or
                (state=='granted' and value=='revoke')):
            raise ValueError('decision unavailable')
        if r.get('at') != generation:
            raise ValueError('stale frame')
        send('decision '+value)
        settle(r.get('until', {}),generation,deadline)
    elif op=='permission':
        if os.environ.get('PROBE_PERMISSION_SERVICE')=='1':
            raise ValueError('use a pending decision')
        if r['target']!='camera' or r['state'] not in ('granted','denied','undetermined'):
            raise ValueError('unsupported fixture')
        if 'message' not in nodes or 'button.enter-code-instead' not in nodes:
            raise ValueError('camera route required')
        state = r['state']
        key = dict(granted='camera',denied='button.open-settings',undetermined='button.continue')[state]
        if key not in nodes:
            send('camera '+state)
            settle({'id':key},generation,deadline)
        settle(r.get('until',{}),0,deadline)
    elif op=='screenshot' and r.get('source')=='androidWindow':
        if not android_state or os.getenv('ARENA_LAYOUT')!='1' or os.getenv('PROBE_ANDROID_NAVIGATION')!='1':
            raise ValueError('Android window unavailable')
        if 'transition' in nodes: raise ValueError('navigation transition in progress')
        frame=generation
        if r.get('at',frame)!=frame: raise ValueError('stale frame')
        send('androidWindow')
        while next_event(deadline-clock())!='captured': pass
        if generation!=frame: raise ValueError('stale frame')
        return dict(frame=frame,source='androidWindow',file=capture_path('android-window'))
    elif op=='screenshot' and r.get('source')=='composeWindow':
        if r.get('at',generation)!=generation: raise ValueError('stale frame')
        # The app may commit again while the window is read, as a Screen does once its
        # content claims the column. Without a named frame, capture the frame that holds.
        while True:
            frame=generation
            send('composeCapture')
            try:
                while next_event(deadline-clock())!='captured': pass
            except ValueError as exc:
                # The host had a newer frame than this request named; read it and ask again.
                if str(exc)!='stale frame' or 'at' in r: raise
                settle({},frame,deadline)
                continue
            if generation==frame: break
            if 'at' in r: raise ValueError('stale frame')
        return dict(frame=frame,source='composeWindow',file=capture_path('compose-window'))
    elif op=='screenshot' and r.get('source')=='compositor':
        deadline=max(deadline,clock()+4)
        if os.getenv('ARENA_LAYOUT') or android_state:
            raise ValueError('compositor unavailable')
        send('compositor')
        while next_event(deadline-clock())!='captured': pass
        return dict(frame=generation,source='compositor',file=str(pathlib.Path('.local/compositor.png').resolve()))
    elif op=='screenshot' and os.environ.get('PROBE_FIRST_SCREEN')!='1' and os.environ.get('PROBE_SURFACE')!='1' and (os.environ.get('GLASS_SCENE') or os.environ.get('COMPOSER') or os.environ.get('PAIR_RUN')):
        if not ctypes.CDLL('/System/Library/Frameworks/CoreGraphics.framework/CoreGraphics').CGPreflightScreenCaptureAccess():
            raise ValueError('compositor capture unavailable')
        window=next((int(l.split()[1]) for l in logs if l.startswith('surface ')),None)
        if not window: raise ValueError('no window')
        path=pathlib.Path('.local/agent.png').resolve()
        last=None
        for _ in range(12):
            if subprocess.call(['/usr/sbin/screencapture','-x','-o','-l',str(window),str(path)]):
                raise ValueError('window capture failed')
            digest=hashlib.sha256(subprocess.check_output(['ffmpeg','-loglevel','error','-i',str(path),'-f','rawvideo','-pix_fmt','rgb24','-'])).digest()
            if last==digest: return {'frame':generation,'file':str(path)}
            last=digest
        raise ValueError('window did not stabilize')
    elif op=='screenshot':
        if 'at' in r:
            if r['at']!=generation: raise ValueError('stale frame')
            send('capture')
        else:
            host.stdin.write('latest capture\n')
            host.stdin.flush()
        while next_event(deadline-clock())!='captured':
            pass
        return {'frame':generation,'file':str(pathlib.Path('.local/agent.png').resolve())}
    elif op!='inspect':
        raise ValueError('unknown operation')
    response = {'frame':generation, 'paint_us':paint_us}
    if op in ime_ops: response.update(ime_info)
    if op in ('dismissKeyboard','restoreKeyboard'):
        response['keyboard']=keyboard_state(deadline)
        response['frame']=generation
        if response['keyboard']['focus']!=nodes['focus'][1]:
            raise ValueError('framework and native focus disagree')
    if op=='hardwareBack': response.update(handled=True,defaultInvoked=False)
    if op=='reduceTransparency': response['changed']=changed
    if op=='systemAppearance': response.update(changed=changed,state=scene_state)
    if held: response['held']=held[0]
    if op=='touchUp': response['pressed']=pressed
    if op=='moveTouch': response['pressed']=outcome=='pressed'
    if op=='fixture':
        response['suppressed']=suppressed
    if op in ('edit','fieldTouch','selectRange','selection'):
        response['selection'] = caret
    if op in ('foreground','inspect'):
        response['state']=scene_state
    if android_state:
        response.update(state=scene_state,focused=window_focus=='focus')
    # Replacing a whole screen is smaller than enumerating all of its removals.
    if (not r.get('full') and before in history and
            nodes.get('screen') == history[before].get('screen')):
        old = history[before]
        response.update(set={k:v for k,v in nodes.items() if old.get(k)!=v},
                        remove=sorted(old.keys()-nodes.keys()))
    else:
        response['tree']=nodes
    return response


try:
    for line in sys.stdin:
        acknowledgements=[]
        start=clock()
        ident=None
        try:
            request=json.loads(line)
            ident=request.get('id')
            result=dispatch(request)
        except (ValueError,KeyError,TypeError,AttributeError,OSError) as exc:
            errors.append(str(exc))
            result={'error':str(exc),'frame':generation}
        if acknowledgements:
            result['accepted_ns']=acknowledgements
        print(json.dumps(dict(id=ident,us=round((clock()-start)*1e6),**result),
                         separators=(',',':')),flush=True)
finally:
    if host:
        if host.poll() is None:
            host.stdin.write('quit\n')
            host.stdin.close()
        host.wait()
