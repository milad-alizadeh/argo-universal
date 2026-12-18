"""Check both sides of the pairing alert without saving the private log."""
def audit(paths):
    events = []
    warnings = 0
    for path in paths:
        with path.open(errors='replace') as stream:
            for line in stream:
                warnings += 'Unbalanced calls to begin/end appearance transitions' in line
                if 'host: attached RNSNavigationController state 2' in line:
                    events.append('attached')
                elif 'host: dismissal completed attached=0 presented=0' in line:
                    events.append('dismissed')
    return dict(unbalanced=warnings, attached=events.count('attached'),
                dismissed=events.count('dismissed'), events=events)


def require(counts, paired):
    if counts['unbalanced']:
        raise RuntimeError('UIKit reported unbalanced appearance transitions')
    if paired and counts['events'] != ['attached', 'dismissed', 'attached']:
        raise RuntimeError('Expected UIKit attachment before and after the pairing alert')
