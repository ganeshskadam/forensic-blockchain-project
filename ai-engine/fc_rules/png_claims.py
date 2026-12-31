"""Limited, offline PNG provenance inspection. Does not authenticate any assertion."""
import struct
import zlib
import re

MAX = 2 * 1024 * 1024
UUID_END = bytes.fromhex("00110010800000aa00389b71")


def require(ok):
    if not ok:
        raise ValueError("Unsupported or malformed structure")


def container(path):
    size = path.stat().st_size
    payload = None
    with path.open("rb") as f:
        require(f.read(8) == b"\x89PNG\r\n\x1a\n")
        for _ in range(65536):
            length, kind = struct.unpack(">I4s", f.read(8))
            require(length + 4 <= size - f.tell())
            if kind == b"caBX":
                require(payload is None and 0 < length <= MAX)
                payload = f.read(length)
                require(zlib.crc32(payload, zlib.crc32(kind)) == int.from_bytes(f.read(4), "big"))
            else:
                f.seek(length + 4, 1)
            if kind == b"IEND":
                require(length == 0 and f.tell() == size)
                return payload
    raise ValueError("Too many chunks")


def boxes(data):
    pos = 0
    for _ in range(2048):
        if pos == len(data):
            return
        size, kind = struct.unpack_from(">I4s", data, pos)
        header = 8
        if size == 1:
            size = struct.unpack_from(">Q", data, pos + 8)[0]
            header = 16
        require(header <= size <= len(data) - pos)
        yield kind, data[pos + header:pos + size]
        pos += size
    raise ValueError("Box limit")


def children(data):
    for kind, content in boxes(data):
        if kind != b"jumb":
            continue
        parts = list(boxes(content))
        require(parts and parts[0][0] == b"jumd")
        desc = parts[0][1]
        require(len(desc) >= 18 and desc[16] & 2)
        name, sep, _ = desc[17:].partition(b"\0")
        require(sep and len(name) <= 1024)
        yield desc[:16], name, parts[1:]


def decode(data):
    # Restrict CBOR to definite lengths, unique string keys and bounded nesting.
    # Ignore numeric and binary values. Do not interpret tags or resolve references.
    pos = count = 0
    def take(n):
        nonlocal pos
        require(n <= len(data) - pos)
        pos += n
        return data[pos-n:pos]

    def read(depth):
        nonlocal count
        count += 1
        require(count <= 16000 and depth <= 20)
        major, arg = divmod(take(1)[0], 32)
        require(arg < 28)
        n = arg if arg < 24 else int.from_bytes(take(1 << (arg-24)), "big")
        if major == 3:
            return take(n).decode("utf8")
        if major == 2:
            take(n)
        if major == 4:
            require(n <= 4096)
            return [read(depth+1) for _ in range(n)]
        if major == 5:
            require(n <= 4096)
            obj = {}
            for _ in range(n):
                key = read(depth+1)
                require(isinstance(key,str) and key not in obj)
                obj[key] = read(depth+1)
            return obj
        if major == 6:
            read(depth+1)
        return None
    value = read(0)
    require(pos == len(data))
    return value


def declarations(data):
    (root,) = children(data)
    require(root[:2] == (b"c2pa"+UUID_END, b"c2pa"))
    manifests = list(nested(root))
    require(0 < len(manifests) <= 64)
    return manifests


def records(manifest):
    require(manifest[0] == b"c2ma"+UUID_END)
    parents = 0
    (store,) = [x for x in nested(manifest) if x[:2] == (b"c2as"+UUID_END,b"c2pa.assertions")]
    actions = []
    for uid, name, parts in nested(store):
        if re.fullmatch(rb"c2pa\.ingredient(?:\.v[23])?(?:__\d+)?", name):
            try:
                require(uid == b"cbor"+UUID_END)
                (payload,) = [v for k,v in parts if k == b"cbor"]
                value = decode(payload)
                require(isinstance(value,dict))
                if parents is not None and value.get("relationship") == "parentOf":
                    parents += 1
            except ValueError:
                parents = None
            continue
        if not re.fullmatch(rb"c2pa\.actions(?:\.v2)?(?:__\d+)?", name):
            continue
        require(uid == b"cbor"+UUID_END)
        (content,) = [body for kind,body in parts if kind == b"cbor"]
        obj = decode(content)
        require(isinstance(obj,dict) and isinstance(obj.get("actions"),list))
        for item in obj["actions"]:
            require(isinstance(item,dict) and isinstance(item.get("action"),str))
            actions.append(item)
    return parents, actions


def nested(parent):
    for kind, body in parent[2]:
        if kind == b"jumb":
            yield from children(struct.pack(">I4s",len(body)+8,kind)+body)


def bmff_store(path):
    """Read a single standard manifest store from a top-level BMFF UUID box."""
    end=path.stat().st_size
    store=None
    found_type=passed_media=False
    with path.open("rb") as f:
        for _ in range(8192):
            pos=f.tell()
            if pos==end:
                return store
            length,code=struct.unpack(">I4s",f.read(8))
            if length==1:
                length=struct.unpack(">Q",f.read(8))[0]
            elif length==0:
                length=end-pos
            stop=pos+length
            require(f.tell()<=stop<=end)
            if code==b"ftyp":
                found_type=True
            if code in (b"moov",b"mdat"):
                passed_media=True
            if code==b"uuid" and stop-f.tell()>=16 and f.read(16)==bytes.fromhex("d8fec3d61b0e483c92975828877ec481"):
                require(stop-f.tell()>=5 and f.read(4)==bytes(4))
                head=f.read(min(32,stop-f.tell()))
                purpose,sep,_=head.partition(b"\0")
                require(sep and purpose not in (b"original",b"update"))
                if purpose==b"manifest":
                    require(found_type and not passed_media and store is None)
                    f.seek(len(purpose)+1-len(head)+8,1)
                    require(8<=stop-f.tell()<=MAX)
                    raw=f.read(stop-f.tell())
                    size,kind=struct.unpack_from(">I4s",raw)
                    if size==1:
                        size=struct.unpack_from(">Q",raw,8)[0]
                    require(kind==b"jumb" and 8<=size<=len(raw) and not any(raw[size:]))
                    store=raw[:size]
            f.seek(stop)
    raise ValueError("Box limit")


def inspect(r,path,bmff=False):
    try:
        data = bmff_store(path) if bmff else container(path)
        r.measure("Embedded BMFF manifest" if bmff else "PNG caBX chunk",data is not None)
        if data is None:
            return
        r.measure("Manifest store bytes" if bmff else "PNG caBX bytes",len(data))
        r.limit("Local metadata only. Signature, signer trust, claim references and binding to the file were not verified.")
        manifests = declarations(data)
        total = len(manifests)
        r.measure("Manifest boxes",total)
        r.covered("Embedded BMFF action declarations in storage order." if bmff else "PNG caBX checksum and embedded actions in manifest storage order.")
        r.limit("Box order does not establish ancestry. Parent declarations are counted without resolving their targets.")
        rows = r.data["manifest_history"] = []
        inspected = earlier = 0
        for index, manifest in enumerate(manifests,1):
            row = dict(index=index, actions=[], parents=None)
            rows.append(row)
            try:
                parents, actions = records(manifest)
                require(actions and len(actions) <= 128)
            except ValueError:
                r.limit("One or more manifests have unavailable or unsupported actions.",True)
                continue
            row["parents"] = parents
            if parents is None:
                r.limit("An ingredient record could not be decoded.",True)
            inspected += len(actions)
            for item in actions:
                action = item["action"]
                label = action[5:] if action in ("c2pa.created","c2pa.edited","c2pa.opened","c2pa.resized","c2pa.converted","c2pa.placed","c2pa.cropped") else "other action"
                source = item.get("digitalSourceType")
                match = re.fullmatch(r"https?://cv[.]iptc[.]org/newscodes/digitalsourcetype/(trainedAlgorithmicMedia|compositeWithTrainedAlgorithmicMedia|composite|digitalCapture)",source) if isinstance(source,str) else None
                kind = match[1] if match else None
                if kind:
                    label += " · " + {"trainedAlgorithmicMedia":"AI-derived media",
                        "compositeWithTrainedAlgorithmicMedia":"composite with AI material",
                        "composite":"composite","digitalCapture":"digital capture"}[kind]
                if len(row["actions"]) < 12:
                    row["actions"].append(label)
                if kind not in ("trainedAlgorithmicMedia","compositeWithTrainedAlgorithmicMedia"):
                    continue
                created = action == "c2pa.created" and kind == "trainedAlgorithmicMedia"
                if index < total:
                    earlier += 1
                    if created:
                        r.data["earlier_creation"] = True
                elif created:
                    r.origin("GENERATION_C2PA_CREATED","The final manifest declares AI generation. This declaration is unverified.")
                else:
                    r.origin("GENERATION_C2PA_COMPONENT","The final manifest references AI-derived material. This may concern only part of the media.")
            if len(actions)>12:
                row["actions"].append("Additional actions omitted from display")
        r.measure("Action records inspected",inspected)
        r.measure("Earlier AI declarations",earlier)
        if earlier:
            r.data["earlier_ai"] = True
            r.note("PNG_EARLIER_AI","Earlier metadata declares AI use. Its relationship to the final file remains unverified.",True)
        elif inspected and not any(f["code"].startswith("GENERATION_C2PA") for f in r.data["findings"]):
            r.note("PNG_CREDENTIAL","No recognized AI source in the inspected actions. Origin remains open.")
    except (ValueError,struct.error,OSError):
        r.limit("BMFF credentials incomplete. Unsupported update, malformed box or 2 MiB limit." if bmff else "PNG chunk or credential inspection incomplete. Check CRC, format, duplicate containers and the 2 MiB caBX limit.",True)
