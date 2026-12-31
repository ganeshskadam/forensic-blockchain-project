"""Local comparisons on the screening grid. No images stored."""
import numpy as np
from numpy.lib.stride_tricks import sliding_window_view
from .edits import event


def grid(a):
    h,w=a.shape
    return a[:h//32*32,:w//32*32].reshape(h//32,32,w//32,32).transpose(0,2,1,3)


def clustered(r,values,usable,label,code,floor):
    # Require four consistent tiles and at least ten usable surrounding tiles.
    windows=sliding_window_view(values,(4,4))
    valid=sliding_window_view(usable,(4,4))
    border=np.ones((4,4),bool)
    border[1:3,1:3]=False
    hits=[]
    for y,x in np.argwhere(valid[:,:,1:3,1:3].all(axis=(2,3))):
        patch=windows[y,x]
        ring=patch[border & valid[y,x]]
        if ring.size<10:
            continue
        inside=patch[1:3,1:3]
        a,b=np.median(inside),np.median(ring)
        if abs(a-b)<floor or max(a,b)<2.5*max(.5,min(a,b)):
            continue
        if np.ptp(inside)>.6*max(1,a) or np.count_nonzero(abs(ring-b)<=max(.75,.4*b))<10:
            continue
        hits.append((abs(a-b),int(x+1)*32,int(y+1)*32,a,b))
    r.measure(label+" regions",len(hits))
    for _,x,y,a,b in sorted(hits,reverse=True)[:3]:
        event(r,f"({x}, {y}) · 64 × 64 pixels",f"{label} {a:.2f} versus surrounding median {b:.2f}.",[(x,y,64,64)])
    if hits:
        r.note(code,label+" differs across neighbouring regions. Check source versions, focus, texture and processing before inferring a splice.",True)


def copies(r,tiles):
    seen={}
    offsets=set()
    for y,x in np.ndindex(tiles.shape[0]-1,tiles.shape[1]-1):
        patch=tiles[y:y+2,x:x+2]
        if patch.std(axis=(2,3)).min()<12:
            continue
        a=patch-patch.mean()
        key=np.packbits(a[:,:,::8,::8]>0).tobytes()
        refs=seen.setdefault(key,[])
        for u,v in refs:
            if max(abs(x-v),abs(y-u))<2 or (y-u,x-v) in offsets:
                continue
            other=tiles[u:u+2,v:v+2]
            if abs(float(patch.mean()-other.mean()))<2:
                continue
            b=other-other.mean()
            similarity=float(np.mean(a*b)/(a.std()*b.std()))
            if similarity<.995:
                continue
            offsets.add((y-u,x-v))
            if len(offsets)<=3:
                event(r,f"({v*32}, {u*32}) ↔ ({x*32}, {y*32})",
                      f"64 × 64 regions with different brightness. Correlation {similarity:.4f}.",
                      [(v*32,u*32,64,64),(x*32,y*32,64,64)])
            break
        if len(refs)<3:
            refs.append((y,x))
    r.measure("Brightness-adjusted offsets",len(offsets))
    if offsets:
        r.note("LEVEL_COPY","Similar textured regions have different brightness. Repeated patterns or graphics can also produce this result.",True)


def inspect(r,g,jpeg=None):
    if min(g.shape)<128:
        r.limit("Local 64-pixel comparisons require a sample at least 128 pixels on each side.")
        return
    t=grid(g.astype(np.float32))
    # Diagonal detail suppresses horizontal and vertical edges.
    d=abs(t[:,:,::2,::2]+t[:,:,1::2,1::2]-t[:,:,::2,1::2]-t[:,:,1::2,::2])
    detail=np.median(d,axis=(2,3))/2
    low=t.reshape(*t.shape[:2],4,8,4,8).mean(axis=(3,5))
    usable=(low.std(axis=(2,3))<8)&(((t<5)|(t>250)).mean(axis=(2,3))<.1)
    r.measure("Low-detail tiles eligible",int(usable.sum()))
    if min(usable.shape)>=4 and usable.sum()>=14:
        clustered(r,detail,usable,"Diagonal detail","NOISE_CLUSTER",3)
        if jpeg is not None:
            clustered(r,grid(jpeg).mean(axis=(2,3)),usable,"JPEG recompression difference","JPEG_CLUSTER",1.5)
    else:
        r.limit("Too few low-detail tiles for local noise comparisons.")
    copies(r,t)
    r.covered("32-pixel grid. Compare four low-detail tiles to their outer ring. Check textured 64-pixel pairs for brightness differences.")
    r.limit("Grid alignment, resizing and texture affect these comparisons. Up to three candidates per copy pattern. Similarity cannot determine which region came first.")
