"""Small synthetic regression benchmark. Never opens user evidence or a database."""
import sys
from pathlib import Path
import numpy as np
from PIL import Image,ImageDraw,ImageFilter
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"ai-engine"))
from fc_rules import Report,geometry


def fixture(seed,kind):
    rng=np.random.default_rng(seed)
    def scene(size):
        im=Image.fromarray(rng.integers(30,215,size=(size,size),dtype=np.uint8)).filter(ImageFilter.GaussianBlur(2))
        draw=ImageDraw.Draw(im)
        for _ in range(size*2):
            x,y=rng.integers(0,size-28,size=2).tolist()
            w,h=rng.integers(5,27,size=2).tolist()
            draw.ellipse((x,y,x+w,y+h),fill=int(rng.integers(0,255)))
        return im
    im=scene(768)
    if kind=="original":
        return np.asarray(im)
    if kind=="blur":
        return np.asarray(im.filter(ImageFilter.GaussianBlur(1)))
    if kind=="independent":
        tile=scene(240)
    else:
        tile=im.crop((48,48,288,288))
        if kind=="rotated":
            tile=tile.transpose(Image.Transpose.ROTATE_90)
        if kind=="scaled":
            tile=tile.resize((192,192),Image.Resampling.BICUBIC)
    im.paste(tile,(440,424))
    return np.asarray(im)


def main():
    import cv2
    print("OpenCV",cv2.__version__,"· controlled fixtures only")
    hits=misses=false=correct=0
    for kind in ("original","blur","independent","copied","rotated","scaled"):
        expected=kind in ("copied","rotated","scaled")
        flags=0
        for seed in range(3):
            gray=fixture(seed+10,kind)
            r=Report("png")
            geometry.inspect(r,gray)
            if r.partial:
                raise SystemExit("Incomplete ORB check. "+str(r.data["limitations"]))
            flag=any(f["code"]=="GEOMETRIC_REPEAT" for f in r.data["findings"])
            flags+=int(flag)
            if expected:
                hits+=int(flag)
                misses+=int(not flag)
            else:
                false+=int(flag)
                correct+=int(not flag)
        print(kind,"flagged",flags,"/ 3")
    print("TP",hits,"FN",misses,"FP",false,"TN",correct)
    print("Fixture sensitivity %.1f%% | false positive rate %.1f%%"%(100*hits/9,100*false/9))
    print("Controls test repeated regions only. An independent paste is outside this detector's target.")
    if hits==0 or false==9:
        raise SystemExit("No useful separation on this small fixture set. Review before release.")
if __name__=="__main__":main()
