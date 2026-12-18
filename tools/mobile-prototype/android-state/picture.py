"""A capture that compares by its pixels. Android's hardware drawing may round a channel differently."""
import subprocess

ROUNDING=2

class Picture:
    def __init__(self,path):
        self.pixels=subprocess.check_output(['ffmpeg','-loglevel','error','-i',str(path),
            '-f','rawvideo','-pix_fmt','rgba','-'])
        assert self.pixels,path

    def __eq__(self,other):
        if self.pixels==other.pixels: return True
        return len(self.pixels)==len(other.pixels) and all(
            abs(a-b)<=ROUNDING for a,b in zip(self.pixels,other.pixels))

    __hash__=None
