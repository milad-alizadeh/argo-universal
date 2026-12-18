mod compose;
use std::{
    ffi::{c_char, CString},
    io::{self, BufRead, BufReader, Write},
    process::{Command, Stdio},
    sync::mpsc,
    thread,
    time::Instant,
};
unsafe extern "C" {
    #[cfg(not(arena))]
    fn decode_test_image(kind:i32, bytes:*mut u8, cap:i32) -> i32;
    #[cfg(not(arena))]
    fn camera_preview(clear:bool) -> *mut std::ffi::c_void;
    #[cfg(not(arena))]
    fn preview_image(image:*mut std::ffi::c_void);
    fn accessibility_tree() -> *const c_char;
    fn accessibility_press(index:i32) -> i32;
    fn start();
    fn next_stack_event(out:*mut c_char,cap:i32)->bool;
    fn moving_stack()->i32;
    fn set_reduced(enabled:bool);
    fn pending_instant()->bool;
    fn settled_instant();
    #[cfg(not(arena))]
    fn mount_pages(spec:*const c_char);
    #[cfg(not(arena))]
    fn show_pages();
    #[cfg(not(arena))]
    fn take_header_back()->bool;
    #[cfg(not(arena))]
    fn header_bounds(dark:bool,center:*mut f64)->bool;
    fn keyboard_transition(shown: bool) -> *const c_char;
    fn inject_memory_warning() -> i32;
    fn appearance_mode(choice:i32)->i32;
    fn take_appearance_event()->i32;
    fn system_appearance(dark:bool);
    #[cfg(not(arena))]
    fn expo_scheme(dark:i32);
    #[cfg(not(arena))]
    fn accessibility_change(transparency:bool,value:bool)->i32;
    fn init_state() -> *const c_char;
    fn change_visibility(visible:bool,ios:bool) -> i32;
    fn scene_event(index:i32) -> *const c_char;
    fn compose_pixels(pixels: *const u8, y: f64) -> i32;
    fn window_image(path:*const c_char, y:f64) -> i32;
    fn mount_picker(slots:*const c_char, selection:*const c_char, y:f64, enabled:i32)->i32;
    fn expo_choose(index:i32)->i32;
    fn expo_choice()->i32;
    fn mount_disclosure(slots:*const c_char,y:f64,action:i32)->i32;
    fn expo_pressed()->i32;
    fn mount_toggle(label: *const c_char, y: f64, on: i32, disabled: i32);
    fn glass_view(x: f64, y: f64, w: f64, h: f64, dark: i32);
    fn wake();
    fn request_tick();
    fn press_at(x: f64, y: f64);
    fn digit(code: i32);
    fn sync_code(value: *const c_char);
    #[cfg(not(arena))]
    fn detach_code();
    fn edit_code(key: i32, text: *mut c_char, capacity: i32) -> i32;
    #[cfg(not(arena))]
    fn focus_pair_field(code: i32) -> i32;
    fn address_focus_event() -> i32;
    fn address_command(op:i32, value:*const c_char) -> i32;
    fn address_field(y: f64, hint: *const c_char, value: *const c_char);
    fn enter_address(text: *const c_char);
    fn edit_query(start:i32, length:i32, text:*const c_char) -> i32;
    fn editor_selection(out:*mut i32) -> i32;
    fn read_address(buffer: *mut c_char, cap: i32) -> i32;
    fn reset_scene();
    fn box_draw(x: f64, y: f64, w: f64, h: f64, r: f64, color: i32);
    fn label(s: *const c_char, x: f64, y: f64, w: f64, size: f64, color: i32, right: i32);
    fn present();
    #[cfg(not(arena))]
    fn initial_composer_url(requested:bool)->*const c_char;
    #[cfg(not(arena))]
    fn deliver_composer_url()->*const c_char;
    #[cfg(not(arena))]
    fn capture_compositor()->i32;
    fn capture(file: *const c_char) -> i32;
    fn poll_input(x: *mut f64, y: *mut f64) -> i32;
}
fn rect(x: f64, y: f64, w: f64, h: f64, r: f64, color: i32) {
    unsafe { box_draw(x, y, w, h, r, color) }
}
fn text(s: &str, x: f64, y: f64, w: f64, size: f64, color: i32, right: bool) -> io::Result<()> {
    let s = CString::new(s)?;
    // AppKit copies UTF-8 before returning. All surface calls stay on the main thread.
    unsafe { label(s.as_ptr(), x, y, w, size, color, right.into()) }
    Ok(())
}
struct Hit {
    top: f64,
    action: String,
}
fn number(s: &str) -> io::Result<f64> {
    s.parse::<f64>().map_err(io::Error::other)
}
#[cfg(arena)]
unsafe extern "C" {
    fn emit_layout(tag:i32, values:*mut f64)->i32;
    fn accessibility_escape(index:i32)->i32;
    fn observed_layout(out:*mut f64)->i32;
    fn measure_tag(tag:i32,out:*mut f64)->bool;
    fn layout_tree(json: *const c_char) -> f64;
    fn ime_input(operation:i32,text:*const c_char,state:*mut i32)->bool;
    fn watcher_accepts(tag:u32,count:u32)->bool;
    fn watcher_events(tag:u32)->*const c_char;
    fn editor_window_focus(focused:bool);
    fn icon_edge(slot:i32,phase:i32,xy:*mut f64,stamp:*mut i64)->bool;
    fn contact_at(slot:i32,x:f64,y:f64,cancel:bool,phase:i32,offsets:*const f64,count:usize,times:*const i64)->*const c_char;
    fn target_at(x:f64,y:f64)->i32;
    fn animate_icon(config:*const c_char)->bool;
    fn navigation_tag(slot:i32)->i32;
    fn navigation_contact(tag:i32,xy:*mut f64,times:*mut i64,cancel:bool)->bool;
    fn is_android_icon(slot:i32)->bool;
    fn dispatch_android_icon(slot:i32,x:f64,y:f64,cancel:bool,point:*mut f64,times:*mut i64,moves:usize)->bool;
    fn target_bounds(id:i32,out:*mut f64)->bool;

    fn take_focus()->bool;
    fn search_focus(active:bool)->bool;
    fn android_activity_back(cancel:bool,timestamp:*mut f64)->bool;
    fn android_default_back()->bool;
    fn android_dialog_back(tag:u32)->bool;
    fn android_field_touch(x:i32,y:i32,cancel:bool,out:*mut i32)->i32;
    fn arena_window_capture()->bool;
    fn arena_launch_options(locale:bool)->*const c_char;
    fn android_activate(tag:i32)->i32;
    fn android_label_nodes(controls:bool)->*const c_char;
    fn android_field_node()->*const c_char;
    fn android_select_accessible(start:i32,length:i32)->i32;
    fn preserve_search_text(stale:bool);
}
#[cfg(arena)]
fn android_icon_contact(input:&mut std::process::ChildStdin,slot:i32,x:f64,y:f64,cancel:bool,offsets:&[f64])->io::Result<bool>{
    if offsets.len()>64 || offsets.len()%2!=0 || offsets.iter().any(|v|!v.is_finite() || v.abs()>760.) {
        println!("error\tinvalid touch offsets");
        return Ok(false);
    }
    let moves=offsets.len()/2;
    let mut point=[0.;66];
    point[2..2+offsets.len()].copy_from_slice(offsets);
    let mut times=[0i64;34];
    if !unsafe {dispatch_android_icon(slot,x,y,cancel,point.as_mut_ptr(),times.as_mut_ptr(),moves)} {
        println!("error\tAndroid button unavailable");
        return Ok(false);
    }
    contact(input,slot,point[0],point[1],cancel,&point[2..2+offsets.len()],Some(&times[..moves+2]))
}
#[cfg(arena)]
fn contact(input:&mut std::process::ChildStdin,slot:i32,x:f64,y:f64,cancel:bool,offsets:&[f64],times:Option<&[i64]>)->io::Result<bool> {
    if let Some(stamps)=times {assert_eq!(stamps.len(),2+offsets.len()/2);}
    let ptr=unsafe {contact_at(slot,x,y,cancel,0,offsets.as_ptr(),offsets.len(),times.map_or(std::ptr::null(),|pair|pair.as_ptr()))};
    if ptr.is_null() {
        println!("error\tinvalid contact or missing responder");
        return Ok(false);
    }
    let data=unsafe {std::ffi::CStr::from_ptr(ptr)}.to_str().map_err(io::Error::other)?;
    writeln!(input,"contact {data}")?;
    Ok(true)
}
fn editor_events(module:&mut compose::Peer,tag:u32,legacy:impl FnOnce()->String)->io::Result<String>{
    #[cfg(arena)]
    if std::env::var("PROBE_LAYOUTLIB").as_deref()==Ok("1"){
        let data=unsafe {watcher_events(tag)};
        if data.is_null(){return Err(io::Error::other("Missing Android TextWatcher events"));}
        return unsafe {std::ffi::CStr::from_ptr(data)}.to_str().map(str::to_owned).map_err(io::Error::other);
    }
    let _=tag;
    module.call(&legacy())
}
// The Compose peer's frame, as the host draws it below the screen title.
#[cfg(not(arena))]
fn compose_path(name:&str)->String {
    if std::env::var("PROBE_PRIVATE_CAPTURE").as_deref()==Ok("1") {
        format!(".local/{name}-{}.png",std::process::id())
    } else {
        format!(".local/{name}.png")
    }
}
#[cfg(not(arena))]
const COMPOSE_TOP:f64=96.;
/// Sends the Compose peer's queued view events to React, one per line.
#[cfg(not(arena))]
fn compose_events(host:&mut compose::Peer,input:&mut std::process::ChildStdin)->io::Result<()>{
    for record in host.call("eventLines")?.split('\u{1e}').filter(|record|!record.is_empty()) {
        writeln!(input,"composeEvent {record}")?;
    }
    Ok(())
}
/// Sends the events of one touch or key. React draws a frame for what they change; the marks around
/// them let the bridge ask for one when only an Android view changed.
#[cfg(not(arena))]
fn compose_input(host:&mut compose::Peer,input:&mut std::process::ChildStdin)->io::Result<()>{
    writeln!(input,"composeTouched")?;
    compose_events(host,input)?;
    writeln!(input,"composeSettled")
}
fn contains(hit:&Hit, x:f64, y:f64)->bool {
    #[cfg(arena)]
    { hit.action.parse().ok() == Some(unsafe {target_at(x,y)}) }
    #[cfg(not(arena))]
    { hit.action!="headerBack" && x>=16. && x<377. && y>=hit.top && y<hit.top+52. }
}
fn paint(lines: &[String], peer: &mut Option<compose::Peer>, _android_style: Option<i32>) -> io::Result<Vec<Hit>> {
    let mut hits = vec![];
    #[cfg(not(arena))]
    if let Some(spec)=lines.first().and_then(|line|line.strip_prefix("pages\t")) {
        let spec=CString::new(spec)?;
        unsafe {mount_pages(spec.as_ptr())}
    }
    unsafe { reset_scene() }
    #[cfg(arena)]
    if !lines.is_empty() {
        let tree=lines[0].strip_prefix("layout\t").ok_or_else(|| io::Error::other("missing layout"))?;
        let json=CString::new(tree)?;
        let count=unsafe{layout_tree(json.as_ptr())};
        if count<0. { return Err(io::Error::other("Invalid layout")); }
        for id in 0..count as i32 {
            let mut bounds=[0.;3];
            if unsafe {target_bounds(id,bounds.as_mut_ptr())} {
                hits.push(Hit{top:bounds[2],action:id.to_string()});
            }
        }
        unsafe{present()}
        return Ok(hits);
    }
    #[cfg(not(arena))]
    let dark = if let Some(choice)=lines.iter().find_map(|line|line.strip_prefix("appearance\t")) {
        let style=match choice {"system"=>0,"light"=>1,"dark"=>2,_=>return Err(io::Error::other("invalid appearance"))};
        let actual=_android_style.unwrap_or_else(||unsafe {appearance_mode(3)});
        if style!=0 && actual!=style-1 {return Err(io::Error::other("style readback mismatch"));}
        if actual<0 {return Err(io::Error::other("style unavailable"));}
        unsafe {expo_scheme(actual)}
        actual==1
    } else {false};
    #[cfg(arena)]
    let dark=false;
    rect(0., 0., 393., 760., 0., if dark {0x000000} else {0xf2f2f7});
    let mut y = 105.;
    let (mut left, mut top) = (0., 0.);
    let mut pill = [0.; 4];
    #[cfg(not(arena))]
    if !lines.iter().any(|line|line.starts_with("camera\t")) { unsafe { camera_preview(true); } }
    for line in lines {
        let fields: Vec<_> = line.split('\t').collect();
        match fields.as_slice() {
            ["colorScheme", _] | ["appearance", _] | ["permission", _, _] | ["pages", _] => {},
            #[cfg(not(arena))]
            ["back", "Back"] => {
                let mut center=[0.;2];
                if !unsafe {header_bounds(dark,center.as_mut_ptr())} {
                    return Err(io::Error::other("Back control missing from mounted stack"));
                }
                hits.push(Hit{top:center[1],action:"headerBack".into()});
            },
            ["camera", _, _] | ["cameraError", "mount"] => {
                rect(32., 120., 328., 99., 20., 0x212233);
                #[cfg(not(arena))]
                unsafe {
                    let image = camera_preview(false);
                    if !image.is_null() { preview_image(image); }
                }
                text(
                    if fields[0]=="cameraError" { "Preview unavailable" } else { "Test frame · No camera" },
                    50.,
                    153.,
                    305.,
                    17.,
                    0xffffff,
                    false,
                )?;
            }
            ["scene", width, height] => {
                left = (393. - number(width)?) / 2.;
                top = (760. - number(height)? - 72.) / 2.;
                rect(
                    0.,
                    0.,
                    393.,
                    760.,
                    0.,
                    if lines.iter().any(|s| s.contains("\tdark\t")) {
                        0x111111
                    } else {
                        0xffffff
                    },
                );
            }
            ["stripe", x, width, color] => {
                let fill = i32::from_str_radix(color.trim_start_matches('#'), 16)
                    .map_err(io::Error::other)?;
                rect(left + number(x)?, top, number(width)?, 160., 0., fill);
            }
            ["box", x, y, w, h] => {
                pill = [left + number(x)?, top + number(y)?, number(w)?, number(h)?]
            }
            ["glass", "regular", "rounded-full", scheme @ ("light" | "dark"), "false", "absent"] =>
            unsafe {
                glass_view(
                    pill[0],
                    pill[1],
                    pill[2],
                    pill[3],
                    i32::from(*scheme == "dark"),
                )
            },
            ["glass", "none", "rounded-full bg-card shadow-card web:bg-glass web:shadow-glass web:backdrop-blur-glass web:backdrop-saturate-180", scheme @ ("light"|"dark"), "false", "absent"] =>
            unsafe {glass_view(pill[0],pill[1],pill[2],pill[3],if *scheme=="dark"{-2}else{-1})},
            ["glass", ..] => return Err(io::Error::other("unsupported glass")),
            ["effectButton", id, title] => {
                let y = top + 184.;
                rect(left + 40., y, 240., 48., 24., 0xe7edf9);
                text(title, left + 95., y + 13., 175., 16., 0x183761, false)?;
                hits.push(Hit {
                    top: y,
                    action: id.to_string(),
                });
            }
            #[cfg(not(arena))]
            ["composeTree", _] => {
                let path=CString::new(compose_path("compose-frame"))?;
                // A stack's frame is the whole Android window, its own header in it.
                let top=if lines.iter().any(|line|line.starts_with("androidStack\t")) {0.} else {COMPOSE_TOP};
                if unsafe {window_image(path.as_ptr(),top)}!=1 {
                    return Err(io::Error::other("missing Compose frame"));
                }
                hits.push(Hit{top,action:"compose".into()});
            }
            #[cfg(not(arena))]
            ["androidStack", _] => {}
            ["title", title] => text(title, 22., 41., 345., 33., if dark {0xffffff} else {0x15151b}, false)?,
            ["message", title, body] => {
                text(title, 33., 245., 335., 24., 0x15151b, false)?;
                text(body, 33., 287., 325., 16., 0x595963, false)?;
                y = 396.;
            }
            ["bottom", n] => {
                y = 730. - n.parse::<f64>().map_err(io::Error::other)? * 58.;
            }
            ["button", id, _, "disclosure", slots] => {
                let index=id.parse::<i32>().map_err(io::Error::other)?;
                let json=CString::new(*slots)?;
                if unsafe {mount_disclosure(json.as_ptr(),y,index)}!=1 {
                    return Err(io::Error::other("unsupported disclosure"));
                }
                if index>=0 { hits.push(Hit{top:y, action:format!("swift-{id}")}); }
                y+=58.;
            }
            ["button", id, title, variant] => {
                let enabled = *id != "-1";
                if enabled {
                    hits.push(Hit {
                        top: y,
                        action: id.to_string(),
                    });
                }
                if *variant != "text" {
                    rect(
                        16.,
                        y,
                        361.,
                        51.,
                        25.,
                        if enabled { 0xdfe7fc } else { 0xe2e2ea },
                    );
                }
                text(
                    title,
                    36.,
                    y + 14.,
                    321.,
                    17.,
                    if enabled { 0x1556b5 } else { 0x6d6d78 },
                    false,
                )?;
                if !enabled {
                    text("Unavailable", 225., y + 17., 130., 13., 0x676771, true)?;
                }
                y += 58.;
            }
            ["code", length, group, value, cursor, _, _] => {
                let content = CString::new(*value)?;
                unsafe { sync_code(content.as_ptr()) }
                let focus = cursor.parse::<isize>().map_err(io::Error::other)?;
                let n = length.parse::<usize>().map_err(io::Error::other)?;
                let gap = group.parse::<usize>().map_err(io::Error::other)?;
                for i in 0..n {
                    let x = 20. + i as f64 * 56. + if i >= gap { 22. } else { 0. };
                    if focus == i as isize {
                        rect(x - 2., y - 2., 54., 64., 12., 0x1556b5);
                    }
                    rect(x, y, 50., 60., 10., 0xffffff);
                    if let Some(ch) = value.chars().nth(i) {
                        text(&ch.to_string(), x + 17., y + 13., 30., 24., 0x18181b, false)?;
                    }
                }
                y += 73.;
            }
            ["body", body] => {
                text(body, 24., y, 343., 14., 0x565663, false)?;
                y += 82.;
            }
            ["address", title, placeholder, value] | ["address", title, placeholder, value, _] => {
                if fields.len()==5 {
                    rect(16., y, 361., 70., 13., 0xffffff);
                    text(title,32.,y+6.,300.,16.,0x15151b,false)?;
                    unsafe { address_field(y,CString::new(*placeholder)?.as_ptr(),CString::new(*value)?.as_ptr()); }
                    y+=71.;
                    continue;
                }
                rect(16., y, 361., 52., 13., if dark {0x1c1c1e} else {0xffffff});
                text(title, 32., y + 15., 110., 16., 0x15151b, false)?;
                let hint = CString::new(*placeholder)?;
                let field = CString::new(*value)?;
                unsafe {
                    address_field(y, hint.as_ptr(), field.as_ptr());
                }
                y += 53.;
            }
            ["footer", body] => {
                text(body, 32., y + 7., 329., 13., if dark {0xaeaeb2} else {0x64646c}, false)?;
                y += 86.;
            }
            ["ExpoPicker", id, _, _, state, slots, selection] => {
                rect(16., y, 361., 52., 13., if dark {0x1c1c1e} else {0xffffff});
                let content=CString::new(*slots)?;
                let value=CString::new(*selection)?;
                if unsafe{mount_picker(content.as_ptr(),value.as_ptr(),y,i32::from(*state=="ready"))}!=1 {
                    return Err(io::Error::other("invalid picker slots"));
                }
                if *state=="ready" {hits.push(Hit{top:y, action:id.to_string()});}
                y+=53.;
            }
            [kind @ ("Switch" | "Picker"), id, title, value, state] => {
                rect(16., y, 361., 52., 13., if dark {0x1c1c1e} else {0xffffff});

                if *state == "ready" {
                    hits.push(Hit {
                        top: y,
                        action: id.to_string(),
                    });
                }
                if let ("Switch", Some(runtime)) = (*kind, peer.as_mut()) {
                    let reply = runtime.call(&format!("{value} {} {title}", *state == "ready"))?;
                    if reply != format!("paint {value}") {
                        return Err(io::Error::other("invalid Compose response"));
                    }
                    let pixels = runtime.pixels()?;
                    if unsafe { compose_pixels(pixels.as_ptr(), y) } != 1 {
                        return Err(io::Error::other("invalid Skia surface"));
                    }
                } else if *kind == "Switch" {
                    let label = CString::new(*title)?;
                    unsafe {
                        mount_toggle(
                            label.as_ptr(),
                            y,
                            i32::from(*value == "true"),
                            i32::from(*state != "ready"),
                        )
                    }
                } else {
                    text(title, 32., y + 15., 210., 16., 0x17171a, false)?;
                    text(
                        &format!("{value}  ⌄"),
                        185.,
                        y + 16.,
                        175.,
                        15.,
                        0x666672,
                        true,
                    )?;
                }
                y += 53.;
            }
            _ => return Err(io::Error::other("unsupported row")),
        }
    }
    unsafe { present() }
    #[cfg(not(arena))]
    unsafe {show_pages()}
    Ok(hits)
}
fn send_appearance(input:&mut std::process::ChildStdin,source:&str)->io::Result<()> {
    let effective=unsafe {appearance_mode(3)};
    let event=unsafe {take_appearance_event()};
    if effective<0 || (event>=0 && event!=effective) {
        return Err(io::Error::other("invalid style notification"));
    }
    let scheme=if effective==1 {"dark"} else {"light"};
    writeln!(input,"appearanceEvent {source} {scheme} {}",event>=0)
}
fn android_appearance(module:&mut compose::Peer, action:&str, value:&str, style:&mut Option<i32>)->io::Result<String>{
    let reply=module.call(&format!("{action} {value}"))?;
    let (scheme,event)=reply.split_once(' ').ok_or_else(||io::Error::other("missing Android appearance"))?;
    let next=match scheme {"light"=>0,"dark"=>1,_=>return Err(io::Error::other("invalid Android appearance"))};
    if (Some(next)!=*style).to_string()!=event {return Err(io::Error::other("Android appearance callback mismatch"));}
    *style=Some(next);
    Ok(reply)
}
fn main() -> Result<(), Box<dyn std::error::Error>> {
    let begin = Instant::now();
    let arg = std::env::args().nth(1);
    let agent = arg.as_deref() == Some("--agent");
    let proof = arg.filter(|_| !agent);
    let mut commands = None;
    let composer = std::env::var_os("COMPOSER").is_some();
    let mut peer = if std::env::var_os("ANDROID_SCENE").is_some() {
        Some(compose::Peer::start()?)
    } else {
        None
    };
    let mode = if composer { "composer" } else { "pair" };
    let mut reload = false;
    loop {
        let begin = if reload {
            paint(&[], &mut peer, None)?;
            Instant::now()
        } else {
            begin
        };
        if !reload { unsafe { start() } }
        let stateful = std::env::var("PROBE_ANDROID_STATE").as_deref() == Ok("1");
        #[cfg(arena)]
        let mut android = if stateful {Some(compose::Peer::android_state()?)} else {None};
        #[cfg(not(arena))]
        let paired = std::env::var_os("PAIR_RUN").is_some() && std::env::var_os("PROBE_FIRST_SCREEN").is_none();
        #[cfg(not(arena))]
        let requested = paired && !reload && std::env::var("PROBE_LAUNCH_COMPOSER").as_deref()==Ok("1");
        #[cfg(not(arena))]
        let mut activity=if std::env::var("PROBE_ARGO_ACTIVITY").as_deref()==Ok("1"){
            if !stateful || !paired || requested {return Err("Argo Activity requires a paired launcher intent".into());}
            Some(compose::Peer::argo_activity()?)
        } else {None};
        // An Argo with an Activity keeps both in one JVM.
        #[cfg(not(arena))]
        let mut android = match &activity {
            _ if !stateful => None,
            Some(host) => Some(host.state()),
            None => Some(compose::Peer::android_state()?),
        };
        #[cfg(not(arena))]
        let android_url = if let Some(module) = android.as_mut() {
            let result = module.call(if requested {"launch view"} else {"launch main"})?;
            if result != if requested {"argo:///settings/composer"} else {"null"} {
                return Err("unexpected Android launch URL".into());
            }
            Some(if requested {result} else {String::new()})
        } else {None};
        let initial = if let Some(module) = android.as_mut() {
            module.call("initial")?
        } else {
            unsafe {std::ffi::CStr::from_ptr(init_state())}.to_str()?.to_owned()
        };
        let mut motion_scale = false;
        if let Some(module) = android.as_mut() {
            motion_scale = std::env::var("PROBE_DEVICE_MOTION").as_deref() == Ok("1");
            let first = module.call(if motion_scale {"initialScale 0"} else {"initialScale 1"})?;
            if first != format!("{motion_scale} 0") {return Err("initial scale mismatch".into());}
            unsafe {set_reduced(motion_scale)}
        }
        let mut android_style=None;
        let scheme = if std::env::var_os("PROBE_APPEARANCE").is_none() {
            "light"
        } else if let Some(module)=android.as_mut() {
            let style=std::env::var("PROBE_DEVICE_STYLE").unwrap_or_else(|_|"light".to_owned());
            if !matches!(style.as_str(),"light"|"dark"){return Err("invalid initial Android scheme".into());}
            android_appearance(module,"system",&style,&mut android_style)?;
            if android_style==Some(1) {"dark"} else {"light"}
        } else {
            if !reload {
                match std::env::var("PROBE_DEVICE_STYLE").as_deref() {
                    Ok("dark") => unsafe {system_appearance(true)},
                    Ok("light") | Err(_) => (),
                    _ => return Err("invalid initial style".into()),
                }
            }
            match unsafe {appearance_mode(3)} {
                0 => "light",
                1 => "dark",
                _ => return Err("initial appearance unavailable".into()),
            }
        };
        #[cfg(arena)]
        let initial_url="";
        #[cfg(not(arena))]
        let initial_url=if let Some(url)=android_url.as_deref() {url} else if paired {
            let url=unsafe {initial_composer_url(requested)};
            if url.is_null(){return Err("invalid launch options".into());}
            unsafe {std::ffi::CStr::from_ptr(url)}.to_str()?
        } else {""};
        #[cfg(arena)]
        let launch=if android.is_some(){
            let locale=std::env::var("ARENA_LOCALE_TEST").as_deref()==Ok("1");
            let data=unsafe {arena_launch_options(locale)};
            if data.is_null(){return Err("MainActivity launch failed".into());}
            unsafe {std::ffi::CStr::from_ptr(data)}.to_str()?
        } else {""};
        #[cfg(not(arena))]
        let launch=if let Some(host)=activity.as_mut(){host.call("launch")?}else{String::new()};
        #[cfg(not(arena))]
        let compose_enabled=std::env::var("PROBE_COMPOSE").as_deref()==Ok("1");
        #[cfg(not(arena))]
        if compose_enabled && activity.is_none(){return Err("Compose content requires the Argo Activity".into());}
        // Android still traverses and draws. Semantic-only agents don't
        // need a PNG copy of every mount in the legacy presentation layer.
        #[cfg(not(arena))]
        let native_only=agent && compose_enabled && std::env::var("PROBE_NATIVE_WINDOW_ONLY").as_deref()==Ok("1");
        #[cfg(arena)]
        let native_only=false;
        let mut child = Command::new("node")
            .env("PROBE_ACTIVITY_OPTIONS",launch)
            .env("PROBE_INITIAL_MOTION",motion_scale.to_string())
            .env("PROBE_INITIAL_URL",initial_url)
            .env("PROBE_INITIAL_SCHEME", scheme)
            .env("PROBE_INITIAL_STATE", initial)
            // A young heap sized for a phone app, not for the whole Mac. It saves about 35 MiB.
            .arg("--max-semi-space-size=1")
            .arg("bridge.mjs")
            .arg(format!("--{mode}"))
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .spawn()?;
        let mut input = child.stdin.take().ok_or("stdin")?;
        let output = child.stdout.take().ok_or("stdout")?;
        if !reload {
            commands = agent.then(read_commands);
        }
        #[cfg(not(arena))]
        let mut code_mounted = false;
        let replay = android.is_none()
            && std::env::var("PROBE_KEYBOARD_FRAMES").as_deref() == Ok("1")
            && std::env::var(if cfg!(arena) {"PROBE_SEARCH_INPUT"} else {"PROBE_EXPO_ADDRESS"}).as_deref() == Ok("1");
        let ime=cfg!(arena) && android.is_some() && std::env::var("PROBE_ANDROID_IME").as_deref()==Ok("1");
        let mut ime_hidden=false;
        let mut editor_tag=0_u32;
        let mut previous_text=String::new();
        let mut foreground = true;
        let mut editor = false;
        let mut shown = false;
        let mut notify = |visible: bool, pipe: &mut std::process::ChildStdin, module: &mut Option<compose::Peer>| -> io::Result<()> {
            if ime && shown!=visible {
                let native=module.as_mut().ok_or(io::Error::other("no Android keyboard"))?;
                let batch=native.call(if visible {"ime 280"} else {"ime 0"})?;
                let event=if visible {"keyboardDidShow"} else {"keyboardDidHide"};
                if !batch.contains(event) {return Err(io::Error::other("keyboard delivery mismatch"));}
                writeln!(pipe,"keyboardFrames {batch}")?;
                shown=visible;
            }
            if replay && shown != visible {
                let json = unsafe { std::ffi::CStr::from_ptr(keyboard_transition(visible)) };
                writeln!(pipe, "keyboardFrames {}", json.to_str().map_err(io::Error::other)?)?;
                shown = visible;
            }
            Ok(())
        };
        #[cfg(arena)]
        let touches=std::env::var("PROBE_TOUCH").as_deref()==Ok("1");
        #[cfg(not(arena))]
        let mut appeared=false;
        let mut generation = 0_u64;
        let phases=cfg!(arena) && std::env::var("PROBE_PHASES").as_deref()==Ok("1");
        let (tx, rx) = mpsc::channel();
        thread::spawn(move || {
            let mut lines = vec![];
            for line in BufReader::new(output).lines().map_while(Result::ok) {
                if line == "end" {
                    if phases {eprintln!("timing rust {} pipe {}",begin.elapsed().as_micros(),lines.len());}
                    if tx.send(std::mem::take(&mut lines)).is_err() {
                        break;
                    }
                    unsafe { wake() }
                } else {
                    lines.push(line)
                }
            }
        });
        let mut hits: Vec<Hit> = vec![];
        let mut count = 0;
        let mut sent: Option<Instant> = None;
        loop {
            {
                let mut buf=[0_i8;96];
                while unsafe {next_stack_event(buf.as_mut_ptr(),96)} {
                    let event=unsafe {std::ffi::CStr::from_ptr(buf.as_ptr())}.to_str()?;
                    writeln!(input,"stack {event}")?;
                }
            }
            let (mut x, mut y) = (0., 0.);
            if let Some(queue) = &commands {
                match queue.try_recv() {
                    Ok(command) if command == "quit" => break,
                    Ok(command) => {
                        let Some((stamp, action)) = command.split_once(' ') else {
                            continue;
                        };
                        if phases {eprintln!("timing rust {} command {}",begin.elapsed().as_micros(),action.split_whitespace().next().unwrap_or(""));}
                        if !(stamp == "latest" && (action.starts_with("composeType ") || matches!(action, "composeEnter" | "keyboard inspect" | "accessibility" | "capture" | "selection" | "fieldNode" | "controlNodes" | "labelNodes" | "imeInput 0"))) && stamp != generation.to_string() {
                            println!("error\tstale frame");
                            continue;
                        }
                        #[cfg(arena)]
                        if action=="androidWindow" {
                            if foreground && android.is_some() && unsafe {arena_window_capture()} {
                                println!("captured");
                            } else {
                                println!("error\tAndroid window unavailable");
                            }
                            continue;
                        }
                        #[cfg(not(arena))]
                        if action=="imeStep" || action=="composeTargets" || action=="composeCapture" || action=="composeEnter" || action.starts_with("composeTap ") || action.starts_with("composeType ") || action.starts_with("composeEdit ") {
                            let Some(host)=activity.as_mut().filter(|_|compose_enabled && foreground && hits.iter().any(|hit|hit.action=="compose")) else {
                                println!("error\tno Compose content");
                                continue;
                            };
                            if action=="imeStep" {
                                if host.call("imeStep")?!="ok" {
                                    println!("error\tno IME animation");
                                } else {
                                    compose_input(host,&mut input)?;
                                }
                            } else if action=="composeTargets" {
                                println!("targets\t{}",host.call("targets")?);
                            } else if action=="composeCapture" {
                                if host.call(&format!("capture {}",compose_path("compose-window")))?!="ok" {return Err("Compose capture failed".into());}
                                println!("captured");
                            } else if action=="composeEnter" || action.starts_with("composeType ") || action.starts_with("composeEdit ") {
                                let sent=match action.strip_prefix("composeType ") {
                                    Some(text)=>host.call(&format!("type {text}"))?,
                                    None if action.starts_with("composeEdit ")=>host.call(&format!("edit {}",&action[12..]))?,
                                    None=>host.call("enter")?,
                                };
                                if sent!="true" {
                                    println!("error\tno focused text input");
                                    continue;
                                }
                                compose_input(host,&mut input)?;
                                if std::env::var_os("PROBE_ACK").is_some() {println!("accepted");}
                            } else {
                                // Pixels of the Compose window, as its semantics bounds give them.
                                let point:Vec<i32>=action[11..].split(' ').map(str::parse).collect::<Result<_,_>>()?;
                                let [x,y]=point.as_slice() else {return Err("invalid Compose point".into())};
                                if host.call(&format!("touch {x} {y}"))?!="true" {
                                    println!("error\tno Compose target");
                                    continue;
                                }
                                compose_input(host,&mut input)?;
                                if std::env::var_os("PROBE_ACK").is_some() {println!("accepted");}
                            }
                            continue;
                        }
                        #[cfg(not(arena))]
                        if let Some(value)=action.strip_prefix("fontScale ") {
                            let host=activity.as_mut().ok_or("missing Activity")?;
                            let scale=value.parse::<f32>()?;
                            if !foreground || !(0.85..=2.0).contains(&scale) {
                                println!("error\tinvalid Activity scale");
                                continue;
                            }
                            let actual=host.call(&format!("scale {scale}"))?.parse::<f64>()?;
                            if actual!=f64::from(scale){return Err("Activity scale mismatch".into());}
                            writeln!(input,"fontScale {actual}")?;
                            if std::env::var_os("PROBE_ACK").is_some() {println!("accepted");}
                            continue;
                        }
                        if let Some(value)=action.strip_prefix("androidMotion ") {
                            let module=android.as_mut().ok_or("missing Android accessibility module")?;
                            let enabled=value.parse::<bool>()?;
                            let result=module.call(if enabled {"scale 0"} else {"scale 1"})?;
                            if !foreground {
                                if result!=format!("{motion_scale} 0") {return Err("paused observer changed".into());}
                                println!("motion\t{motion_scale}\t0");
                                continue;
                            }
                            motion_scale=enabled;
                            if result!=format!("{value} 1") && result!=format!("{value} 0") {
                                return Err("Android scale mismatch".into());
                            }
                            unsafe {set_reduced(enabled)}
                            writeln!(input,"motionEvent {result}")?;
                            if std::env::var_os("PROBE_ACK").is_some() {println!("accepted");}
                            continue;
                        }
                        if let Some(raw)=action.strip_prefix("modalBack ") {
                            let tag=raw.parse::<u32>()?;
                            if !ime || !foreground || (editor && !ime_hidden) || tag==0 {
                                println!("error\tmodal Back unavailable");
                                continue;
                            }
                            #[cfg(arena)]
                            if std::env::var("PROBE_ANDROID_NAVIGATION").as_deref()==Ok("1") {
                                if !unsafe {android_dialog_back(tag)} {return Err("Android dialog key rejected".into());}
                                writeln!(input,"topRequestClose 1 {tag}")?;
                                if std::env::var_os("PROBE_ACK").is_some() {println!("accepted");}
                                continue;
                            }
                            let module=android.as_mut().ok_or("missing Android dialog")?;
                            let event=module.call(&format!("modal {tag} back"))?;
                            if event!=format!("topRequestClose 1 {tag}") {return Err("incorrect dialog target".into());}
                            writeln!(input,"{event}")?;
                            if std::env::var_os("PROBE_ACK").is_some() {println!("accepted");}
                            continue;
                        }
                        if action=="imeBack" {
                            if !ime || !foreground || !editor || ime_hidden {
                                println!("error\tIME not visible");
                                continue;
                            }
                            ime_hidden=true;
                            notify(false,&mut input,&mut android)?;
                            writeln!(input,"keyboard inspect")?;
                            if std::env::var_os("PROBE_ACK").is_some() {println!("accepted");}
                            continue;
                        }
                        if matches!(action,"hardwareBack" | "cancelActivityBack") {
                            let cancel=action=="cancelActivityBack";
                            #[cfg(arena)]
                            if std::env::var("PROBE_ANDROID_NAVIGATION").as_deref()==Ok("1") {
                                let mut timestamp=0.;
                                if !foreground || !unsafe {android_activity_back(cancel,&mut timestamp)} {
                                    println!("error\tActivity Back unavailable");
                                    continue;
                                }
                                if !cancel {writeln!(input,"hardwareBack {timestamp}")?;}
                                if std::env::var_os("PROBE_ACK").is_some() {println!("accepted");}
                                if cancel {println!("backCancelled");}
                                continue;
                            }
                            #[cfg(not(arena))]
                            if let Some(host)=activity.as_mut(){
                                // A window above the Activity's, such as a Dialog's, has the keys.
                                if compose_enabled && !cancel && host.call("windowBack")?=="true" {
                                    compose_input(host,&mut input)?;
                                    if std::env::var_os("PROBE_ACK").is_some() {println!("accepted");}
                                    continue;
                                }
                                let stamp=host.call(if cancel {"cancel"}else{"back"})?.parse::<f64>()?;
                                if !stamp.is_finite() || (if cancel {stamp!=0.}else{stamp<=0.}) {return Err("Activity Back mismatch".into());}
                                if !cancel {writeln!(input,"hardwareBack {stamp}")?;}
                                if std::env::var_os("PROBE_ACK").is_some() {println!("accepted");}
                                if cancel {println!("backCancelled");}
                                continue;
                            }
                            if cancel {
                                println!("error\tActivity Back unavailable");
                                continue;
                            }
                            let module = android.as_mut().ok_or("missing Android device events")?;
                            let timestamp = module.call(action)?.parse::<f64>()?;
                            writeln!(input,"hardwareBack {timestamp}")?;
                            if std::env::var_os("PROBE_ACK").is_some() {println!("accepted");}
                            continue;
                        }
                        if matches!(action, "blur" | "focus") {
                            let module = android.as_mut().ok_or("missing Android AppState")?;
                            #[cfg(arena)]
                            unsafe {editor_window_focus(action=="focus")}
                            #[cfg(not(arena))]
                            if let Some(host)=activity.as_mut(){
                                if host.call(action)?!="ok"{return Err("Activity focus rejected".into());}
                            }
                            let event = module.call(action)?;
                            if event != action { return Err("unexpected focus event".into()); }
                            writeln!(input,"lifecycle {event}")?;
                            if std::env::var_os("PROBE_ACK").is_some() {println!("accepted");}
                            continue;
                        }
                        if let Some(value)=action.strip_prefix("systemAppearance ") {
                            if !matches!(value,"light"|"dark") || std::env::var_os("PROBE_APPEARANCE").is_none() {
                                println!("error\tinvalid system style");
                                continue;
                            }
                            if let Some(module)=android.as_mut() {
                                let reply=android_appearance(module,"system",value,&mut android_style)?;
                                if std::env::var_os("PROBE_ACK").is_some() {println!("accepted");}
                                writeln!(input,"appearanceEvent {value} {reply}")?;
                                continue;
                            }
                            if unsafe {appearance_mode(3)}<0 {return Err("missing appearance module".into());}
                            unsafe {system_appearance(value=="dark")}
                            if std::env::var_os("PROBE_ACK").is_some() {println!("accepted");}
                            send_appearance(&mut input,value)?;
                            continue;
                        }
                        #[cfg(not(arena))]
                        if let Some(value)=action.strip_prefix("reduceMotion ").or_else(||action.strip_prefix("reduceTransparency ")) {
                            let transparency=action.starts_with("reduceTransparency ");
                            let enabled=value.parse::<bool>().map_err(io::Error::other)?;
                            let changed=unsafe {accessibility_change(transparency,enabled)};
                            if changed<0 {return Err("motion event mismatch".into());}
                            if std::env::var_os("PROBE_ACK").is_some() {println!("accepted");}
                            let kind=if transparency {"transparencyEvent"} else {"motionEvent"};
                            writeln!(input,"{kind} {enabled} {changed}")?;
                            continue;
                        }
                        #[cfg(not(arena))]
                        if action=="incomingComposer" {
                            if let Some(module) = android.as_mut() {
                                let url = module.call("newIntent")?;
                                if url != "argo:///settings/composer" {return Err("unexpected Android intent".into());}
                                if std::env::var_os("PROBE_ACK").is_some() {println!("accepted");}
                                writeln!(input,"incomingURL {url}")?;
                                continue;
                            }
                            let address=unsafe {deliver_composer_url()};
                            if address.is_null() {return Err("native URL delivery failed".into());}
                            let url=unsafe {std::ffi::CStr::from_ptr(address)}.to_str()?;
                            if std::env::var_os("PROBE_ACK").is_some() {println!("accepted");}
                            writeln!(input,"incomingURL {url}")?;
                            continue;
                        }
                        if action == "memoryWarning" {
                            if android.is_some() {
                                println!("error\tiOS notification unavailable");
                                continue;
                            }
                            let serial = unsafe { inject_memory_warning() };
                            if serial == 0 {
                                return Err("missing or duplicate memory warning".into());
                            }
                            writeln!(input, "lifecycle memoryWarning {serial}")?;
                            if std::env::var_os("PROBE_ACK").is_some() {
                                println!("accepted");
                            }
                            continue;
                        }
                        if matches!(action,"background"|"foreground") {
                            let count=unsafe {change_visibility(action=="foreground",android.is_none())};
                            if count<=0 { return Err("invalid scene transition".into()); }
                            #[cfg(not(arena))]
                            if let Some(host)=activity.as_mut(){
                                if host.call(action)?!="ok"{return Err("Activity lifecycle rejected".into());}
                            }
                            let mut message=String::from("lifecycle");
                            if let Some(module) = android.as_mut() {
                                message.push(' ');
                                let events=module.call(action)?;
                                if action=="foreground" {
                                    let result=module.call("motion")?;
                                    let (value,changed)=result.split_once(' ').ok_or("missing scale")?;
                                    let enabled=value.parse::<bool>()?;
                                    if changed!=if enabled!=motion_scale {"1"} else {"0"} {
                                        return Err("resume observer mismatch".into());
                                    }
                                    if enabled!=motion_scale {
                                        motion_scale=enabled;
                                        unsafe {set_reduced(enabled)}
                                        if events!="active focus" {return Err("unexpected resume events".into());}
                                        message.push_str(&format!("active motion={value} focus"));
                                    } else {message.push_str(&events);}
                                } else {message.push_str(&events);}
                            } else {
                                for i in 0..count {
                                    let state=unsafe {std::ffi::CStr::from_ptr(scene_event(i))}.to_str()?;
                                    message.push(' ');
                                    message.push_str(state);
                                }
                            }
                            foreground = action == "foreground";
                            if !foreground { notify(false, &mut input, &mut android)?; }
                            writeln!(input,"{message}")?;
                            if foreground { notify(editor && !ime_hidden, &mut input, &mut android)?; }
                            if std::env::var_os("PROBE_ACK").is_some() {println!("accepted");}
                            continue;
                        }
                        #[cfg(not(arena))]
                        if matches!(action, "fixture qr" | "fixture blank" | "fixture rotated") {
                            let kind = match action { "fixture blank"=>0, "fixture qr"=>1, _=>2 };
                            if std::env::var_os("PROBE_ACK").is_some() { println!("accepted"); }
                            let mut bytes = [0u8; 2048];
                            let start = Instant::now();
                            let n = unsafe { decode_test_image(kind, bytes.as_mut_ptr(), bytes.len() as i32) };
                            eprintln!("timing {action} decode_us {}", start.elapsed().as_micros());
                            if n <= 0 {
                                println!("error\t{}", if n==0 {"no barcode detected"} else {"decoder unavailable"});
                            } else {
                                let event = std::str::from_utf8(&bytes[..n as usize])?;
                                eprintln!("source barcode {event}");
                                writeln!(input,"fixture scan {event}")?;
                            }
                            continue;
                        }
                        if matches!(
                            action,
                            "decision deny" | "decision block" | "decision grant" | "decision revoke"
                                | "keyboard inspect" | "keyboard dismiss" | "keyboard restore"
                                | "back" | "push language"
                                | "fixture failed"
                                | "camera granted"
                                | "camera denied"
                                | "camera undetermined"
                        ) {
                            writeln!(input, "{action}")?;
                            if std::env::var_os("PROBE_ACK").is_some() {
                                println!("accepted");
                            }
                            continue;
                        }
                        #[cfg(not(arena))]
                        if matches!(action, "focus code" | "focus address") {
                            let code = action == "focus code";
                            if !code_mounted || unsafe { focus_pair_field(code as i32) } == 0 {
                                println!("error\tresponder unavailable");
                                continue;
                            }
                            writeln!(input,"{}", if code { "focusCode" } else { "blurCode" })?;
                            if std::env::var_os("PROBE_ACK").is_some() {println!("accepted");}
                            continue;
                        }
                        #[cfg(arena)]
                        if std::env::var("PROBE_ANDROID_NAVIGATION").as_deref()==Ok("1") &&
                           (action.starts_with("tap ") || action.starts_with("cancelTouch ")) {
                            let (op,id)=action.split_once(' ').unwrap();
                            let mut fields=id.split_whitespace();
                            let slot=fields.next().ok_or("missing slot")?.parse::<i32>()?;
                            let tag=unsafe {navigation_tag(slot)};
                            let mut xy=[0.;3];
                            let mut times=[0_i64;2];
                            let cancel=op=="cancelTouch";
                            let mounted=unsafe {target_bounds(slot,xy.as_mut_ptr())};
                            if let Some(px)=fields.next() {
                                xy[0]=px.parse::<u16>()? as f64/2.;
                                xy[1]=fields.next().ok_or("missing y")?.parse::<u16>()? as f64/2.;
                            }
                            if !foreground || tag<=0 || !mounted ||
                               !unsafe {navigation_contact(tag,xy.as_mut_ptr(),times.as_mut_ptr(),cancel)} {
                                println!("error\tAndroid navigation target unavailable");
                            } else if contact(&mut input,slot,xy[0],xy[1],cancel,&[],Some(&times))? &&
                                      std::env::var_os("PROBE_ACK").is_some() {
                                println!("accepted");
                            }
                            continue;
                        }
                        #[cfg(arena)]
                        if let Some(args)=action.strip_prefix("iconEdge ") {
                            let (phase,id)=args.split_once(' ').ok_or("missing edge target")?;
                            let (phase,slot)=(phase.parse::<i32>()?,id.parse::<i32>()?);
                            let mut xy=[0.;3];
                            let mut stamp=0_i64;
                            if !foreground || !unsafe {target_bounds(slot,xy.as_mut_ptr())} ||
                               !unsafe {icon_edge(slot,phase,xy.as_mut_ptr(),&mut stamp)} {
                                println!("error\tAndroid edge unavailable");
                                continue;
                            }
                            let ptr=unsafe {contact_at(slot,xy[0],xy[1],phase==3,phase,std::ptr::null(),0,&stamp)};
                            if ptr.is_null(){return Err("lost edge target".into());}
                            let data=unsafe {std::ffi::CStr::from_ptr(ptr)}.to_str()?;
                            writeln!(input,"contact {data}")?;
                            if std::env::var_os("PROBE_ACK").is_some(){println!("accepted");}
                            continue;
                        }
                        #[cfg(arena)]
                        if let Some(id)=action.strip_prefix("iconCancel ").or_else(||action.strip_prefix("iconUp ")) {
                            let slot=id.parse::<i32>()?;
                            let mut bounds=[0.;3];
                            let cancel=action.starts_with("iconCancel ");
                            if !foreground || !unsafe {target_bounds(slot,bounds.as_mut_ptr())} {
                                println!("error\tAndroid button unavailable");
                            } else if android_icon_contact(&mut input,slot,bounds[0],bounds[1],cancel,&[])?
                                && !cancel && std::env::var_os("PROBE_ACK").is_some() {
                                println!("accepted");
                            }
                            continue;
                        }
                        #[cfg(arena)]
                        if let Some(args)=action.strip_prefix("cancelTouch ").or_else(||action.strip_prefix("moveTouch ")) {
                            let cancel=action.starts_with("cancelTouch ");
                            let mut fields=args.split_whitespace();
                            let slot=fields.next().ok_or("missing slot")?.parse::<i32>()?;
                            let offsets=fields.map(str::parse::<f64>).collect::<Result<Vec<_>,_>>()?;
                            let mut bounds=[0.;3];
                            if !cancel && foreground && unsafe {is_android_icon(slot)} && !offsets.is_empty()
                                && unsafe {target_bounds(slot,bounds.as_mut_ptr())} {
                                if android_icon_contact(&mut input,slot,bounds[0],bounds[1],false,&offsets)?
                                    && std::env::var_os("PROBE_ACK").is_some() { println!("accepted"); }
                            } else if !touches || !unsafe {target_bounds(slot,bounds.as_mut_ptr())} ||
                                unsafe {target_at(bounds[0],bounds[1])}!=slot {
                                println!("error\ttouch unavailable");
                            } else {
                                if contact(&mut input,slot,bounds[0],bounds[1],cancel,&offsets,None)?
                                    && std::env::var_os("PROBE_ACK").is_some() {println!("accepted");}
                            }
                            continue;
                        }
                        #[cfg(arena)]
                        if let Some(value)=action.strip_prefix("androidClick ") {
                            let tag:i32=value.parse()?;
                            if !foreground || tag<=0 || unsafe {android_activate(tag)}!=tag {
                                println!("error\tAndroid click unavailable");
                            } else {
                                writeln!(input,"androidClick {tag}")?;
                                if std::env::var_os("PROBE_ACK").is_some(){println!("accepted");}
                            }
                            continue;
                        }
                        #[cfg(arena)]
                        if action=="labelNodes" || action=="controlNodes" {
                            let data=unsafe {android_label_nodes(action=="controlNodes")};
                            if !foreground || data.is_null() {
                                println!("error\tAndroid labels unavailable");
                            } else {
                                let json=unsafe {std::ffi::CStr::from_ptr(data)}.to_str()?;
                                println!("accessibility\t{json}");
                            }
                            continue;
                        }
                        #[cfg(arena)]
                        if action=="fieldNode" {
                            let node=unsafe {android_field_node()};
                            if !foreground || node.is_null() {
                                println!("error\tAndroid field unavailable");
                            } else {
                                let json=unsafe {std::ffi::CStr::from_ptr(node)}.to_str()?;
                                println!("accessibility\t[{json}]");
                            }
                            continue;
                        }
                        if action == "accessibility" {
                            let data = unsafe { accessibility_tree() };
                            if data.is_null() {
                                println!("error\taccessibility unavailable");
                            } else {
                                let json = unsafe { std::ffi::CStr::from_ptr(data) }.to_str()?;
                                println!("accessibility\t{json}");
                            }
                            continue;
                        }
                        #[cfg(arena)]
                        if let Some(index) = action.strip_prefix("escape ") {
                            let tag = unsafe {accessibility_escape(index.parse()?)};
                            if tag<=0 {println!("error\taccessibility escape unavailable");}
                            else {
                                writeln!(input,"viewEscape {tag}")?;
                                if std::env::var_os("PROBE_ACK").is_some() {println!("accepted");}
                            }
                            continue;
                        }
                        if let Some(index) = action.strip_prefix("activate ") {
                            let slot = unsafe { accessibility_press(index.parse()?) };
                            if slot < 0 {
                                println!("error\taccessibility press unavailable");
                            } else {
                                #[cfg(arena)]
                                writeln!(input, "{slot}")?;
                                if std::env::var_os("PROBE_ACK").is_some() { println!("accepted"); }
                            }
                            continue;
                        }
                        if let Some(range)=action.strip_prefix("selectRange ").or_else(||action.strip_prefix("axSelect ")).or_else(||action.strip_prefix("fieldTouch ")).or_else(||action.strip_prefix("fieldCancel ")) {
                            if !ime || !foreground || !editor || editor_tag==0 {
                                println!("error\tselection unavailable");
                                continue;
                            }
                            let (start,length)=range.split_once(' ').ok_or("missing range")?;
                            let (start,length)=(start.parse::<i32>()?,length.parse::<i32>()?);
                            let mut range=[start,length];
                            let outcome=if action.starts_with("fieldTouch ") || action.starts_with("fieldCancel ") {
                                #[cfg(arena)]
                                unsafe {android_field_touch(start,length,action.starts_with("fieldCancel "),range.as_mut_ptr())}
                                #[cfg(not(arena))]
                                {0}
                            } else if action.starts_with("axSelect ") {
                                #[cfg(arena)]
                                unsafe {android_select_accessible(start,length)}
                                #[cfg(not(arena))]
                                {0}
                            } else {unsafe {edit_query(start,length,std::ptr::null())}};
                            match outcome {
                                1 => (),
                                -1 => {println!("error\tsplit composed character"); continue;}
                                _ => {println!("error\tselection rejected"); continue;}
                            }
                            let [start,length]=range;
                            let end=start+length;
                            let event=editor_events(android.as_mut().ok_or("missing Android editor")?,editor_tag,
                                ||format!("select {editor_tag} {start} {end}"))?;
                            if event=="unchanged" {
                                println!("rangeReady");
                            } else if event==format!("topSelectionChange {editor_tag} {start} {end}") {
                                writeln!(input,"textEdit {event}")?;
                            } else {return Err("selection event mismatch".into());}
                            continue;
                        }
                        if action == "selection" {
                            let mut range = [0; 2];
                            match unsafe { editor_selection(range.as_mut_ptr()) } {
                                1 => println!("selection\t{}\t{}", range[0], range[1]),
                                -1 => println!("error\tnative text or selection mismatch"),
                                _ => println!("error\tfield has no active editor"),
                            }
                            continue;
                        }
                        if let Some(args)=action.strip_prefix("imeInput ") {
                            #[cfg(not(arena))]
                            { let _=args; println!("error\tAndroid input connection unavailable"); continue; }
                            #[cfg(arena)]
                            {
                                let (op,text)=args.split_once(' ').unwrap_or((args,""));
                                let op=op.parse::<i32>()?;
                                let text=CString::new(text)?;
                                let mut state=[0;5];
                                if !ime || !foreground || !editor || editor_tag==0 ||
                                   !unsafe {ime_input(op,text.as_ptr(),state.as_mut_ptr())} {
                                    println!("error\tAndroid input connection unavailable");
                                    continue;
                                }
                                if op!=0 && std::env::var_os("PROBE_ACK").is_some(){println!("accepted");}
                                let [start,end,caret,size,changed]=state;
                                let mut status=changed;
                                if op!=0 && changed==0 {
                                    let module=android.as_mut().ok_or("missing Android editor")?;
                                    let events=editor_events(module,editor_tag,||unreachable!())?;
                                    if events!="unchanged" {
                                        if !events.split('|').all(|e|e.starts_with("topSelectionChange ")) {
                                            return Err("unexpected text event on a span-only edit".into());
                                        }
                                        writeln!(input,"textEdit {events}")?;
                                        status=2;
                                    }
                                }
                                println!("imeState\t{start}\t{end}\t{caret}\t{size}\t{status}");
                                if changed==0 {continue;}
                            }
                        } else {
                            if let Some(args) = action.strip_prefix("edit ") {
                                let mut parts = args.splitn(3, ' ');
                                let start = parts.next().ok_or("missing start")?.parse::<i32>()?;
                                let length = parts.next().ok_or("missing length")?.parse::<i32>()?;
                                let text = CString::new(parts.next().ok_or("missing text")?)?;
                                match unsafe { edit_query(start, length, text.as_ptr()) } {
                                    1 => (),
                                    -1 => { println!("error\tsplit composed character"); continue; }
                                    _ => { println!("error\tedit rejected"); continue; }
                                }
                            } else {
                                act(action, &hits)?;
                            }
                            if std::env::var_os("PROBE_ACK").is_some() && !matches!(action,"capture"|"compositor") {
                                println!("accepted");
                            }
                            if matches!(action,"capture"|"compositor") {
                                continue;
                            }
                        }
                    }
                    Err(mpsc::TryRecvError::Disconnected) => break,
                    _ => {}
                }
            }
            let poll=Instant::now();
            let click = unsafe { poll_input(&mut x, &mut y) };
            if phases && poll.elapsed().as_micros()>500 {eprintln!("timing rust {} poll {}",begin.elapsed().as_micros(),poll.elapsed().as_micros());}
            if proof.is_some() && begin.elapsed().as_secs() > 15 {
                return Err("proof timed out".into());
            }
            let button=unsafe{expo_pressed()};
            if button>=0 {
                eprintln!("source Expo Button.onButtonPress {button}");
                writeln!(input,"{button}")?;
            }
            #[cfg(not(arena))]
            if unsafe {take_header_back()} {writeln!(input,"back")?;}
            match unsafe {expo_choice()} {
                -1=>{},
                i if i>=0=>{writeln!(input,"selection {i}")?;},
                _=>return Err("missing picker tag".into()),
            }
            if click < 0 {
                break;
            }
            if click == 3 || click == 4 {
                writeln!(input, "toggle {}", click == 4)?;
            } else if click == 2 {
                writeln!(input, "tick")?;
            } else if click > 1 && sent.is_none() {
                let mut buffer = [0_i8; 16];
                match unsafe { edit_code(click, buffer.as_mut_ptr(), 16) } {
                    1 => {
                        let value = unsafe { std::ffi::CStr::from_ptr(buffer.as_ptr()) }.to_str()?;
                        writeln!(input, "code {value}")?;
                    }
                    0 => {}
                    _ => return Err("native code edit failed".into()),
                }
            }
            match unsafe {address_focus_event()} {
                flag @ (0|1) => writeln!(input,"addressFocus {flag}")?,
                2 => println!("returned"),
                _=>{}
            }
            let mut value = [0_i8; 1024];
            match unsafe { read_address(value.as_mut_ptr(), 1024) } {
                1 => {
                    // read_address writes a nul-terminated string on success.
                    let text = unsafe { std::ffi::CStr::from_ptr(value.as_ptr()) }.to_str()?;
                    if ime {
                        let mut caret=[0;2];
                        if editor_tag==0 || unsafe {editor_selection(caret.as_mut_ptr())}!=1 {
                            return Err("Android editor selection unavailable".into());
                        }
                        let hex=|value:&str|value.as_bytes().iter().map(|b|format!("{b:02x}")).collect::<String>();
                        let request=||format!("text {editor_tag} {} {} :{} :{}",caret[0],caret[0]+caret[1],hex(&previous_text),hex(text));
                        let events=editor_events(android.as_mut().ok_or("missing Android editor")?,editor_tag,request)?;
                        previous_text=text.to_owned();
                        if events!="unchanged" {writeln!(input,"textEdit {events}")?;}
                    } else {
                        writeln!(input, "address {}", text.replace(['\n', '\r', '\t'], ""))?;
                    }
                }
                -1 => return Err("address too long".into()),
                _ => {}
            }
            // Consecutive timing requests precede the responder result. Drain
            // only already queued curves, preserving order before a scene commit.
            #[cfg(not(arena))]
            let message=rx.try_recv();
            #[cfg(arena)]
            let mut message=rx.try_recv();
            #[cfg(arena)]
            while let Ok(lines)=&message {
                let [line]=lines.as_slice() else {break};
                let Some(curve)=line.strip_prefix("opacity\t") else {break};
                let curve=CString::new(curve)?;
                if !unsafe {animate_icon(curve.as_ptr())} {
                    return Err("opacity target unmounted".into());
                }
                message=rx.try_recv();
            }
            match message {
                Ok(lines) if lines.len()==1 && lines[0]=="stackSettled" => {
                    unsafe {settled_instant()}
                    continue;
                }
                Ok(lines) if lines.len()==1 && (lines[0].starts_with("fontScaleResult\t") || lines[0].starts_with("modalClose\t") || lines[0]=="rangeReady") => {
                    println!("{}",lines[0]);
                    continue;
                }
                Ok(lines) if lines.len()==1 && lines[0]=="defaultBack" => {
                    let module = android.as_mut().ok_or("missing Android device events")?;
                    #[cfg(arena)]
                    if std::env::var("PROBE_ANDROID_NAVIGATION").as_deref()==Ok("1") {
                        if !unsafe {android_default_back()} {return Err("missing Activity default callback".into());}
                        println!("moveTaskToBack");
                        continue;
                    }
                    #[cfg(not(arena))]
                    if let Some(host)=activity.as_mut(){
                        if host.call("default")?!="ok"{return Err("Activity default Back rejected".into());}
                        println!("moveTaskToBack");
                        continue;
                    }
                    if module.call("defaultBack")? != "defaultBack" {return Err("missing default callback".into());}
                    println!("defaultBack");
                    continue;
                }
                Ok(lines) if lines.len()==1 && lines[0].starts_with("styleRequest\t") => {
                    let code=match &lines[0][13..] {"auto"=>0,"light"=>1,"dark"=>2,_=>return Err("invalid scheme".into())};
                    if let Some(module)=android.as_mut() {
                        let request=if cfg!(arena)&&code==0 {"unspecified"} else {&lines[0][13..]};
                        let reply=android_appearance(module,"override",request,&mut android_style)?;
                        writeln!(input,"appearanceEvent override {reply}")?;
                        continue;
                    }
                    if unsafe {appearance_mode(code)}<0 {return Err("missing appearance module".into());}
                    send_appearance(&mut input,"override")?;
                    continue;
                }
                #[cfg(arena)]
                Ok(lines) if lines.len()==1 && lines[0].starts_with("measure\t") => {
                    let mut fields=lines[0].split('\t').skip(1);
                    let request=fields.next().ok_or("measurement id")?.parse::<u64>()?;
                    let tag=fields.next().ok_or("measurement tag")?.parse::<i32>()?;
                    let mut rect=[0_f64;6];
                    if !unsafe {measure_tag(tag,rect.as_mut_ptr())} {
                        return Err(format!("no mounted layout for tag {tag}").into());
                    }
                    let [x,y,w,h,px,py]=rect;
                    writeln!(input,"measured {request} {x} {y} {w} {h} {px} {py}")?;
                    continue;
                }
                #[cfg(arena)]
                Ok(lines) if lines.len()==1 && lines[0].starts_with("inputCommand\t") => {
                    let active=lines[0]=="inputCommand\tfocusSearch";
                    if (active || lines[0]=="inputCommand\tblurSearch") && unsafe {search_focus(active)} {
                        writeln!(input,"{}",if active {"focus"} else {"blur"})?;
                    } else {println!("error\tSearch responder unavailable");}
                    continue;
                }
                #[cfg(not(arena))]
                Ok(lines) if lines.len()==1 && lines[0].starts_with("inputCommand\t") => {
                    if !code_mounted { continue; }
                    let action=&lines[0]["inputCommand\t".len()..];
                    let result = match action {
                        "blurCode"=>unsafe {focus_pair_field(2)},
                        "focusCode"=>unsafe {focus_pair_field(1)},
                        "blurAddress"=>unsafe {address_command(0,std::ptr::null())},
                        "focusAddress"=>unsafe {address_command(1,std::ptr::null())},
                        _=>0,
                    };
                    if result==0 {println!("error\tkeyboard command unavailable");}
                    else if action.ends_with("Code") {writeln!(input,"{action}")?;}
                    continue;
                }
                Ok(lines) if lines.len() == 1 && (lines[0].starts_with("keyboard\t") || lines[0] == "held" || lines[0] == "pressed" || lines[0] == "suppressed" || lines[0].starts_with("lifecycle\t") || lines[0].starts_with("motion\t") || lines[0].starts_with("warning\t")) => {
                    println!("{}",lines[0]);
                    continue;
                }
                Ok(lines) if lines.len() == 1 && lines[0] == "requestTick" => {
                    unsafe { request_tick() }
                    continue;
                }
                Ok(mut lines) => {
                    #[cfg(arena)]
                    if ime {
                        let mut stale=false;
                        if let Some(row)=lines.iter().find_map(|s|s.strip_prefix("editorTag\t")) {
                            let (tag,count)=row.split_once('\t').ok_or("missing event counter")?;
                            let module=android.as_mut().ok_or("missing Android editor")?;
                            let (tag,count)=(tag.parse::<u32>()?,count.parse::<u32>()?);
                            stale=if std::env::var("PROBE_LAYOUTLIB").as_deref()==Ok("1"){
                                !unsafe {watcher_accepts(tag,count)}
                            }else{match module.call(&format!("accepts {tag} {count}"))?.as_str() {
                                "true"=>false, "false"=>true, _=>return Err("bad counter reply".into())
                            }};
                            if stale {
                                if tag!=editor_tag {return Err("stale editor identity".into());}
                                let field=lines.iter_mut().find(|s|s.starts_with("search\t")).ok_or("missing Search")?;
                                let (prefix,_)=field.rsplit_once('\t').ok_or("invalid Search row")?;
                                *field=format!("{prefix}\t{previous_text}");
                                lines.push(format!("editorPending\t{count}"));
                                // JS and the host share stderr. Emit one complete record per pipe write.
                                io::stderr().write_all(format!("source stale Search {tag} {count}\n").as_bytes())?;
                            }
                        }
                        unsafe {preserve_search_text(stale)}
                    }
                    let before = Instant::now();
                    if phases {eprintln!("timing rust {} paint-start",begin.elapsed().as_micros());}
                    #[cfg(not(arena))]
                    if let Some(row)=lines.iter_mut().find(|line|line.starts_with("composeTree\t")) {
                        let host=activity.as_mut().filter(|_|compose_enabled).ok_or("missing Compose Activity")?;
                        if host.call(&format!("mount {}",&row[12..]))?!="ok" {return Err("Compose mount failed".into());}
                        compose_events(host,&mut input)?;
                        if !native_only && host.call(&format!("capture {}",compose_path("compose-frame")))?!="ok" {return Err("Compose frame failed".into());}
                        // The agent sees what Compose's accessibility reports, not the React tree.
                        *row=format!("composeTree\t{}",host.call("targets")?);
                    }
                    hits = if native_only {
                        if !lines.iter().any(|line|line.starts_with("composeTree\t")) {
                            return Err("missing Android Activity content".into());
                        }
                        vec![Hit{top:0.,action:"compose".into()}]
                    } else {
                        paint(&lines, &mut peer, android_style)?
                    };
                    #[cfg(not(arena))]
                    {
                        if !appeared {
                            if let Some(host)=activity.as_mut(){
                                if host.call("appeared")?!="ok" {return Err("Expo pre-draw blocked".into());}
                            }
                            appeared=true;
                        }
                        let mounted = lines.iter().any(|line| line.starts_with("code\t"));
                        let auto_focus = mounted && !code_mounted;
                        if !mounted && code_mounted { unsafe {detach_code()} }
                        code_mounted = mounted;
                        if auto_focus {
                            if unsafe { focus_pair_field(1) } == 0 {
                                return Err("code autofocus failed".into());
                            }
                            writeln!(input, "focusCode")?;
                            continue;
                        }
                    }
                    #[cfg(arena)]
                    let inset = {
                        let mut values=[0.;7];
                        let tag=unsafe {observed_layout(values.as_mut_ptr())};
                        if unsafe {emit_layout(tag,values.as_mut_ptr())} == 1 {
                            let [x,y,w,h,..]=values;
                            writeln!(input,"viewLayout {tag} {x} {y} {w} {h}")?;
                        }
                        (tag!=0).then_some((values[4],values[5],values[6]))
                    };
                    #[cfg(arena)]
                    if unsafe {take_focus()} {writeln!(input,"focus")?;}
                    if ime {
                        editor_tag=lines.iter().find_map(|line|line.strip_prefix("editorTag\t")).and_then(|s|s.split('\t').next()).unwrap_or("0").parse()?;
                        previous_text=lines.iter().find_map(|line|line.strip_prefix("search\t")).and_then(|row|row.split('\t').nth(2)).unwrap_or("").to_owned();
                    }
                    if replay || ime {
                        editor = lines.iter().any(|line| {
                            line == "focus\tsearch"
                                || (line.starts_with("address\t") && line.ends_with("\tfocused"))
                                || (line.starts_with("code\t") && line.split('\t').nth(4)
                                    .and_then(|v| v.parse::<i32>().ok()).is_some_and(|v| v >= 0))
                        });
                        if !editor { ime_hidden=false; }
                        notify(editor && foreground && !ime_hidden, &mut input, &mut android)?;
                    }
                    let rendered = before.elapsed().as_micros();
                    let now = begin.elapsed().as_micros();
                    let latency = sent
                        .take()
                        .map(|t| t.elapsed().as_micros())
                        .unwrap_or_default();
                    if agent {
                        generation += 1;
                        #[cfg(arena)]
                        if let Some((padding,top,height))=inset {
                            println!("node\tkeyboardInset\t{padding}\t{top}\t{height}");
                        }
                        if unsafe {moving_stack()!=0 || pending_instant()} { println!("node\ttransition\tmoving"); }
                        for line in &lines {
                            if !line.starts_with("layout\t") && !line.starts_with("pages\t") {println!("node\t{line}");}
                        }
                        for hit in &hits {
                            println!("hit\t{}\t{}", hit.action, hit.top);
                        }
                        if phases {eprintln!("timing rust {} paint-end {}",begin.elapsed().as_micros(),generation);}
                        println!("paint\t{generation}\t{now}\t{rendered}");
                    } else {
                        println!(
                            "commit_us={now} paint_us={rendered} input_us={latency} {lines:?}"
                        );
                    }
                    if let Some(dir) = &proof {
                        if hits
                            .iter()
                            .any(|h| h.action == if composer { "native" } else { "0" })
                        {
                            if reload {
                                if lines[0] != "title\tAdd a Server" {
                                    return Err("unexpected reload route".into());
                                }
                                println!("reload_us={now}");
                                break;
                            }
                            if count == 22 {
                                if !lines.iter().any(|l| l == "code\t6\t3\t2") {
                                    return Err("form did not receive the key".into());
                                }
                                let path = CString::new(format!("{dir}/digit.png"))?;
                                if unsafe { capture(path.as_ptr()) } == 0 {
                                    return Err("digit capture".into());
                                }
                                break;
                            }
                            let expected = if count % 2 == 0 { "true" } else { "false" };
                            if composer
                                && !lines.iter().any(|l| {
                                    l.starts_with("Switch")
                                        && l.ends_with(&format!("\t{expected}\tready"))
                                })
                            {
                                return Err("unexpected toggle state".into());
                            }
                            if !composer {
                                let expected_title = if count % 2 == 0 {
                                    "title\tAdd a Server"
                                } else {
                                    "title\tEnter code"
                                };
                                if lines[0] != expected_title {
                                    return Err("unexpected route".into());
                                }
                            }
                            if count == 0 {
                                println!(
                                    "inspectable_us={now} pid={} child={}",
                                    std::process::id(),
                                    child.id()
                                );
                                if std::env::var_os("SAMPLE_RSS").is_some() {
                                    io::stdin().read_line(&mut String::new())?;
                                }
                            }
                            if count < 2 {
                                let path = CString::new(format!("{dir}/{mode}-{count}.png"))?;
                                if unsafe { capture(path.as_ptr()) } == 0 {
                                    return Err("capture failed".into());
                                }
                            }
                            if count == 20 && composer {
                                break;
                            }
                            count += 1;
                            if count == 22 {
                                unsafe { digit(50) }
                            } else {
                                unsafe { press_at(330., if composer { 130. } else { 697. }) }
                            }
                        }
                    }
                }
                Err(mpsc::TryRecvError::Disconnected) => return Err("bridge closed".into()),
                _ => {}
            }
            if click == 1
                && sent.is_none()
                && !(composer && peer.is_none() && y < 157.)
                && x >= 16.
                && x < 377.
            {
                if let Some(hit) = hits.iter().find(|h| contains(h,x,y)) {
                    // SwiftUI handles control events directly. A click in its
                    // padding can reach the surface without an Android peer.
                    if hit.action == "native" && peer.is_none() {
                        continue;
                    }
                    sent = Some(Instant::now());
                    if hit.action == "native" {
                        let reply = peer.as_mut().ok_or("no Compose surface")?.call("tap")?;
                        let value = reply
                            .strip_prefix("change ")
                            .ok_or("unsupported Compose response")?;
                        eprintln!("source Compose.toggleable {value}");
                        writeln!(input, "toggle {value}")?;
                    } else if hit.action.starts_with("swift-") {
                        return Err("Expo Button did not receive native press".into());
                    } else {
                        #[cfg(arena)]
                        if unsafe {is_android_icon(hit.action.parse()?)} {
                            if !android_icon_contact(&mut input,hit.action.parse()?,x,y,false,&[])? {
                                sent=None;
                            }
                            continue;
                        }
                        #[cfg(arena)]
                        if touches {
                            contact(&mut input,hit.action.parse()?,x,y,false,&[],None)?;
                            continue;
                        }
                        writeln!(input, "{}", hit.action)?;
                    }
                }
            }
        }
        drop(input);
        if !child.wait()?.success() {
            return Err("bridge failed".into());
        }
        if proof.is_none() || composer || reload {
            break;
        }
        reload = true;
    }
    Ok(())
}

fn read_commands() -> mpsc::Receiver<String> {
    let (tx, rx) = mpsc::channel();
    thread::spawn(move || {
        for line in io::stdin().lock().lines().map_while(Result::ok) {
            if tx.send(line).is_err() {
                break;
            }
            unsafe { wake() }
        }
        unsafe { wake() }
    });
    rx
}
// Private control pipe from agent.py. No shell evaluation, global events or arbitrary paths.
fn act(command: &str, hits: &[Hit]) -> io::Result<()> {
    let (op, value) = command.split_once(' ').unwrap_or((command, ""));
    match op {
        "choose" if hits.iter().any(|h|h.action=="nativePicker") => {
            let index=value.parse::<i32>().map_err(io::Error::other)?;
            let result=unsafe{expo_choose(index)};
            if result!=1 {println!("error\tunsupported native menu action {result}");}
        }
        "tap" => {
            if let Some(hit) = hits.iter().find(|h| h.action == value) {
                #[cfg(not(arena))]
                if value=="headerBack" { unsafe {press_at(30.,hit.top)} }
                else { unsafe { press_at(196., hit.top + 25.) } }
                #[cfg(arena)]
                {
                    let mut rect=[0.;3];
                    let id=hit.action.parse().map_err(io::Error::other)?;
                    if unsafe {target_bounds(id,rect.as_mut_ptr())} {
                        unsafe { press_at(rect[0],rect[1]) }
                    }
                }
            } else {
                println!("error\tcontrol unavailable")
            }
        }
        "digit" if value.len() == 1 && value.as_bytes()[0].is_ascii_digit() => unsafe {
            digit(value.as_bytes()[0] as i32)
        },
        "returnAddress" => {
            if unsafe {address_command(2,std::ptr::null())}==0 {println!("error\tno focused Swift editor");}
        }
        "address" if std::env::var("PROBE_EXPO_ADDRESS").as_deref()==Ok("1") => {
            if unsafe {address_command(2,CString::new(value)?.as_ptr())}==0 {println!("error\tno focused Swift editor");}
        }
        "address" => {
            let text = CString::new(value)?;
            unsafe { enter_address(text.as_ptr()) }
        }
        #[cfg(not(arena))]
        "compositor" => {
            let code=unsafe {capture_compositor()};
            if code==0 { println!("captured"); }
            else if code==7 { println!("error\tcompositor unavailable: session locked"); }
            else { println!("error\tcompositor capture failed {code}"); }
        }
        "capture" => {
            if unsafe { capture(c".local/agent.png".as_ptr()) } != 0 {
                println!("captured")
            } else {
                println!("error\tcapture failed")
            }
        }
        _ => println!("error\tunknown command"),
    }
    Ok(())
}
