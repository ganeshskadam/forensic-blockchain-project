from datetime import datetime, timedelta, timezone
"""ForensiChain demo mailer. No secrets in the repository, stdout or argv."""
import base64, getpass, json, os, re, smtplib, ssl, sys, tempfile
from pathlib import Path
from email.message import EmailMessage
from email.utils import make_msgid

folder = Path.home()/".config"/"forensichain"
config = folder/"gmail.json"

def connect(address, password):
    client = smtplib.SMTP_SSL("smtp.gmail.com",465,timeout=12,context=ssl.create_default_context())
    client.login(address,password)
    return client

def setup():
    if not sys.stdin.isatty():
        raise SystemExit("Run setup from an interactive terminal.")
    address = input("Project Gmail address: ").strip().lower()
    password = getpass.getpass("Gmail App Password (hidden): ").replace(" ","")
    if not re.fullmatch(r"[a-z0-9.]+@gmail\.com", address) or len(password)!=16:
        raise SystemExit("Check Gmail address and 16-character App Password.")
    with connect(address,password):
        pass
    folder.mkdir(mode=0o700,parents=True,exist_ok=True)
    if folder.is_symlink() or folder.stat().st_uid != os.getuid():
        raise SystemExit("Check ownership of configuration directory.")
    folder.chmod(0o700)
    with tempfile.NamedTemporaryFile(mode="w",dir=folder,delete=False) as f:
        json.dump([address,password],f)
    os.replace(f.name,config)
    print("Gmail login verified. Saved private local configuration.")

def send():
    if config.is_symlink() or config.stat().st_mode & 0o077 or config.stat().st_uid!=os.getuid():
        raise SystemExit(1)
    address,password=json.loads(config.read_text())
    data=json.load(sys.stdin)
    notice=data.get("kind")=="emailChanged"
    attachment=data.get("kind")=="encryptedBackup"
    if not attachment and not notice and not re.fullmatch(r"[0-9]{8}",data["code"]):
        raise SystemExit(1)
    dest=data["email"]
    if not re.fullmatch(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}",dest):
        raise SystemExit(1)
    code=data.get("code","")
    if not attachment and not notice:
        expires=datetime.fromisoformat(data["issued"].replace("Z","+00:00"))+timedelta(minutes=5)
        expiry=expires.astimezone(timezone(timedelta(hours=5,minutes=30))).strftime("%d %b %Y, %I:%M:%S %p IST")
    if attachment:
        step="PRIVATE RECOVERY"
        title="Your encrypted recovery document"
        subject="Encrypted recovery PDF"
        intro="Your password-protected PDF is attached. Open it with the separate PDF password shown in ForensiChain."
        note="Save the attachment offline. Store its password separately. Never forward this email or share the document."
    elif data.get("kind")=="verifyBackup":
        step="VERIFY DESTINATION"
        title="Confirm your recovery inbox"
        subject="Recovery delivery verification"
        intro="Enter this code only on the ForensiChain recovery screen to confirm where to send your encrypted PDF."
        note="This code confirms the delivery address. It cannot open the PDF."
    elif notice:
        step="ACCOUNT SECURITY"
        title="Your sign-in email has changed"
        subject="Sign-in email changed"
        intro="Your previous address can no longer be used to sign in. Existing sessions have been revoked."
        note="Your password and authenticator settings are unchanged."
    elif data.get("kind")=="changeEmail":
        step="ACCOUNT SECURITY"
        title="Confirm your new sign-in address"
        subject="Email change verification"
        intro="Sign in with your current account. Open Change email, choose Enter code and enter the new address and this code."
        note="Only complete this step if you requested the change. Your existing sessions will close."
    elif data["setup"]:
        step="02 / 02"
        title="Set your investigator password"
        subject="Password setup code"
        intro="Your administrator approved your access request. Open ForensiChain, select Finish setup and enter this code with your employee ID and official email."
        note="Choose a new password of at least 12 characters. Your earlier email verification code cannot be used here."
    else:
        step="01 / 02"
        title="Verify your official email"
        subject="Email verification code"
        intro="We received a request for investigator access. Enter this code under Request access in ForensiChain to confirm your email address."
        note="An administrator will review your request. If approved, you will receive a separate code to set your password."
    warning="Never share this code, including with an administrator. If you did not request access, ignore this email and contact your administrator."
    message=EmailMessage()
    message["From"]="ForensiChain Security <"+address+">"
    message["To"]=dest
    message["Subject"]="ForensiChain | "+subject
    if attachment:
        warning="If you did not request this document, contact your security team immediately."
    if notice:
        warning="If you did not authorize this change, contact your administrator immediately."
    plain="" if attachment or notice else f"{subject}: {code}\nValid once until {expiry}.\n\n"
    message.set_content(f"{title}\n\n{intro}\n\n{plain}{note}\n\n{warning}\nForensiChain Security")
    label="FORENSICHAIN" if notice or data.get("kind")=="changeEmail" else "ADMINISTRATOR" if data.get("kind") else "INVESTIGATOR ACCESS"
    logo=Path(__file__).resolve().parents[1]/"frontend/public/forensichain.png"
    try:
        image=logo.read_bytes()
    except OSError:
        image=None
    cid=make_msgid(domain="forensichain.invalid")
    mark=(f'<img src="cid:{cid[1:-1]}" width="48" height="48" alt="" '
          'style="border:0;border-radius:12px;vertical-align:middle;margin-right:12px">' if image else "")
    panel="" if attachment or notice else f"""    <div style="text-align:center;background:#eefaf6;border:1px solid #b8e1d4;border-radius:12px;padding:16px 6px">
    <div style="color:#126353;font-size:14px">{subject}</div>
    <div style="font:bold 30px/1.7 monospace;letter-spacing:3px;color:#092d32">{code}</div>
    <div style="font-size:13px">Single use<br>Expires {expiry}</div></div>
"""
    message.add_alternative(f"""<!doctype html><html lang="en"><body style="margin:0;background:#edf3f4">
    <div style="display:none;max-height:0;overflow:hidden">{title}.</div>
    <div style="max-width:540px;margin:20px auto;background:white;color:#193440;font:16px/1.55 Arial,sans-serif">
    <div style="padding:14px 22px;background:#071722;color:white;font-size:21px;font-weight:bold">{mark}Forensi<span style="color:#65efbc">Chain</span></div>
    <div style="padding:24px">
    <strong style="color:#08705d;font-size:12px;letter-spacing:1px">{label} &nbsp; {step}</strong>
    <h1 style="font-size:24px;line-height:1.25;margin:10px 0">{title}</h1>
    <p>{intro}</p>
    {panel}
    <p>{note}</p>
    <p style="padding-top:16px;border-top:1px solid #d9e5e5;font-size:14px;color:#425562">{warning}</p>
    <div style="font-size:12px;color:#53696d">ForensiChain Security · Automated message</div>
    </div></div></body></html>""",subtype="html")
    if image:
        message.get_payload()[-1].add_related(image,maintype="image",subtype="png",
                                             cid=cid,disposition="inline")
    if attachment:
        pdf=base64.b64decode(data["pdf"],validate=True)
        if not pdf.startswith(b"%PDF-") or b"/Encrypt " not in pdf or b"/AESV3" not in pdf:
            raise ValueError("Expected encrypted PDF")
        message.add_attachment(pdf,maintype="application",subtype="pdf",filename="ForensiChain-Recovery.pdf")
    with connect(address,password) as client:
        client.send_message(message,from_addr=address,to_addrs=[dest])

if __name__=="__main__":
    os.umask(0o077)
    try:
        if sys.argv[1:]==["setup"]: setup()
        elif sys.argv[1:]==["send"]: send()
        else: raise SystemExit("Use setup or send")
    except smtplib.SMTPAuthenticationError:
        raise SystemExit("Gmail login refused. Check account and App Password.")
    except Exception:
        raise SystemExit("Mail unavailable. Check network, Gmail settings and local configuration.")
