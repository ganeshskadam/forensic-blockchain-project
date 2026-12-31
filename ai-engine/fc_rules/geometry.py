"""Offline self-matching. Independent checks on geometry and surrounding pixels."""
import numpy as np
from .edits import event


def candidates(gray):
    import cv2
    # Deterministic ordering, no random model fitting or downloaded weights.
    cv2.setNumThreads(1)
    detector=cv2.ORB_create(2200,1.2,8,24)
    keys,desc=detector.detectAndCompute(np.ascontiguousarray(gray),None)
    if desc is None or len(keys)<20:
        return len(keys),[]
    pts=np.asarray([kp.pt for kp in keys],float)
    matcher=cv2.BFMatcher(cv2.NORM_HAMMING)
    choices={}
    for i,group in enumerate(matcher.knnMatch(desc,desc,k=min(12,len(keys)))):
        far=[m for m in group if np.sum((pts[i]-pts[m.trainIdx])**2)>=48**2]
        if len(far)>=2 and far[0].distance<=54 and far[0].distance<.78*far[1].distance:
            choices[i]=(far[0].trainIdx,far[0].distance)
    pairs=[]
    for i,(j,dist) in choices.items():
        if i>=j or choices.get(j,(-1,))[0]!=i:
            continue
        a,b=sorted((tuple(pts[i]),tuple(pts[j])))
        pairs.append((dist,a,b))
    return len(keys),[(a,b) for _,a,b in sorted(pairs)[:300]]


def consensus(pairs):
    # Fit rotation, uniform scale and translation with complex coordinates.
    # Check both directions to accommodate pairs that cross the sorting axis.
    if len(pairs)<8:
        return None
    xy=np.asarray(pairs,dtype=float)
    z=xy[...,0]+1j*xy[...,1]
    a,b=z.T
    i,j=np.triu_indices(min(48,len(a)),1)
    best=None
    for target,other in ((b,a),(a,b)):
        valid=np.abs(a[i]-other[j])>=24
        u,v=i[valid],j[valid]
        ratios=(b[u]-target[v])/(a[u]-other[v])
        for m,k in zip(ratios,u):
            if not .5<=abs(m)<=2:
                continue
            offset=b[k]-m*a[k]
            fwd=abs(m*a+offset-b)
            rev=abs(m*b+offset-a)
            inside=np.minimum(fwd,rev)<=3
            if inside.sum()<8 or (best and inside.sum()<=len(best[0])):
                continue
            x=np.where(fwd<=rev,a,b)[inside]
            y=np.where(fwd<=rev,b,a)[inside]
            # Multiple scale levels at one corner must not count as separate evidence.
            keep=[]
            for idx in range(len(x)):
                if all(abs(x[idx]-x[q])>=7 and abs(y[idx]-y[q])>=7 for q in keep):
                    keep.append(idx)
                    if len(keep)>=40:
                        break
            if len(keep)<8 or (best and len(keep)<=len(best[0])):
                continue
            x,y=x[keep],y[keep]
            if min(np.linalg.eigvalsh(np.cov([w.real,w.imag]))[0] for w in (x,y))<36:
                continue
            dx=x-x.mean()
            scale=np.vdot(dx,y-y.mean())/np.vdot(dx,dx)
            shift=y.mean()-scale*x.mean()
            if .5<=abs(scale)<=2 and np.median(abs(scale*x+shift-y))<=2:
                best=x,y,scale,shift
                if len(x)>=32:
                    return best
    return best


def confirm(gray,fit):
    x,y,m,t=fit
    # Match context beyond each feature using bilinear sampling and normalized correlation.
    h,w=gray.shape
    offsets=np.arange(-12,13,2)
    sample=x[:,None,None]+offsets[None,None,:]+1j*offsets[None,:,None]
    warped=sample*m+t
    def extract(z):
        u,v=z.real,z.imag
        valid=((u>=0)&(v>=0)&(u<w-1)&(v<h-1)).all(axis=(1,2))
        i,j=np.clip(u.astype(int),0,w-2),np.clip(v.astype(int),0,h-2)
        du,dv=u-i,v-j
        values=((1-dv)*((1-du)*gray[j,i]+du*gray[j,i+1])+
                dv*((1-du)*gray[j+1,i]+du*gray[j+1,i+1]))
        values=values.reshape(len(x),-1)
        return values-values.mean(axis=1,keepdims=True),valid
    a,ok=extract(sample)
    b,ok2=extract(warped)
    corr=(a*b).sum(axis=1)/np.maximum(np.linalg.norm(a,axis=1)*np.linalg.norm(b,axis=1),1e-8)
    return ok & ok2 & (a.std(axis=1)>5) & (b.std(axis=1)>5) & (corr>=.75)


def inspect(r,gray):
    if min(gray.shape)<160:
        r.limit("Geometry check skipped below a 160 pixel working edge.",True)
        return
    try:
        count,pairs=candidates(gray)
    except Exception:
        r.limit("OpenCV ORB unavailable or feature extraction failed.",True)
        return
    r.covered("ORB feature pairs on the resized luminance image. Tested scale range 0.5–2× and rotations.")
    r.measure("ORB keypoints",count)
    r.measure("Reciprocal pairs examined",len(pairs))
    r.limit("Uniform areas, small edits, compression and unusual transformations can hide matches. Repeated architecture, logos or textures can produce real matches.")
    if count<20:
        r.limit("Too few distinct features for geometric screening.",True)
        return
    fit=consensus(pairs)
    if fit is None:
        return
    x,y,m,t=fit
    checked=confirm(gray,fit)
    n=int(checked.sum())
    r.measure("Geometrically consistent pairs",len(x))
    r.measure("Pixel neighbourhoods confirmed",n)
    if n<6 or n<.6*len(x):
        return
    r.measure("Relative scale (×)",round(float(abs(m)),3))
    r.measure("Relative rotation (degrees)",round(float(np.angle(m,deg=True)),1))
    r.note("GEOMETRIC_REPEAT","Spatially separated features share a transformation and similar surrounding pixels. Inspect for a copied region or naturally repeated objects. The direction of copying is unknown.",True)
    for u,v in list(zip(x[checked],y[checked]))[:3]:
        event(r,f"({u.real:.0f}, {u.imag:.0f}) ↔ ({v.real:.0f}, {v.imag:.0f})",
              "Matched centres in the working image. Compare the surrounding patterns and boundaries.",
              [(u.real,u.imag,0,0),(v.real,v.imag,0,0)])


def seams(r,gray):
    """Find unusually strong rectangular borders on a coarse grid. No splice verdict."""
    a=gray.astype(np.float32)
    h,w=a.shape
    if min(h,w)<96:
        return
    def lines(arr,side):
        diff=np.abs(np.diff(arr,axis=1))
        summed=np.vstack([np.zeros((1,diff.shape[1])),np.cumsum(diff,axis=0)])
        avg=(summed[side:]-summed[:-side])/side
        return np.pad(avg,((0,0),(1,0)))
    strongest=None
    for size in (32,64,128):
        if min(h,w)<size+32:
            continue
        y,x=np.mgrid[8:h-size-8:8,8:w-size-8:8]
        v=lines(a,size)
        u=lines(a.T,size)
        edges=np.stack([v[y,x],v[y,x+size],u[x,y],u[x,y+size]])
        neighbours=np.stack([v[y,x-4],v[y,x+size+4],u[x,y-4],u[x,y+size+4],
                             v[y,x+4],v[y,x+size-4],u[x,y+4],u[x,y+size-4]])
        weak=edges.min(axis=0)
        score=weak/np.maximum(5,neighbours.mean(axis=0))
        idx=np.unravel_index(score.argmax(),score.shape)
        if score[idx]>=4 and (strongest is None or score[idx]>strongest[0]):
            strongest=(score[idx],x[idx],y[idx],size)
    r.covered("Square boundary check at 32, 64 and 128 pixels where space permits, on an 8-pixel grid.")
    if strongest:
        ratio,x,y,size=strongest
        r.measure("Boundary contrast ratio",round(float(ratio),2))
        event(r,f"({x}, {y}) · {size} × {size} pixels","Four sharp borders. Check inserts, captions, graphics and natural rectangular objects.",[(x,y,size,size)])
        r.note("RECTANGULAR_EDGE","A square boundary stands out from neighbouring edges. This can occur in an ordinary screenshot or a pasted region.")
