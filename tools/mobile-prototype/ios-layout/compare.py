"""Share of pixels that differ from the leased Simulator's picture, by more than 12 of 255.

Leaves out the status bar and home bar areas, which are the system's. With --marks it also
writes where they differ.
"""

import os
import subprocess
import sys

from run import out

width, height, top, bottom = 1206, 2622, 186, 102


def pixels(path):
    command = ["ffmpeg", "-v", "error", "-i", path, "-f", "rawvideo", "-pix_fmt", "gbrp", "-"]
    data = subprocess.check_output(command)
    assert len(data) == width * height * 3, (path, len(data))
    return data


def differences(one, other):
    size = width * height
    planes = [
        [abs(a - b) for a, b in zip(one[at : at + size], other[at : at + size])]
        for at in (0, size, 2 * size)
    ]
    return [max(point) for point in zip(*planes)]


def compare(name, marks):
    real = pixels(os.path.join(out, "reference", name + ".png"))
    ours = pixels(os.path.join(out, name + ".png"))
    far = differences(real, ours)
    seen = far[top * width : (height - bottom) * width]
    share = 100 * sum(value > 12 for value in seen) / len(seen)
    print(f"{name:16} {share:6.3f}%   average {sum(seen) / len(seen):.3f} of 255")
    if marks:
        command = ["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "gray"]
        command += ["-s", f"{width}x{height}", "-i", "-", os.path.join(out, name + ".marks.png")]
        picture = bytes(255 if value > 12 else 0 for value in far)
        subprocess.run(command, input=picture, check=True)


if __name__ == "__main__":
    marks = "--marks" in sys.argv
    for name in sys.argv[1:]:
        if name != "--marks":
            compare(name, marks)
