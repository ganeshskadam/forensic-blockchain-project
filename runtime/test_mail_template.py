import io, json, unittest
from unittest.mock import MagicMock, patch
from tempfile import TemporaryDirectory
from pathlib import Path
import gmail

class TestMail(unittest.TestCase):
    def test_templates(self):
        with TemporaryDirectory() as temp:
            cfg=Path(temp)/"config"
            cfg.write_text(json.dumps(["sender@example.invalid","unused"]))
            cfg.chmod(0o600)
            for setup in (True,False):
                msg=dict(email="recipient@example.invalid",setup=setup,code="00112233",issued="2026-12-23T10:00:00.000Z")
                server=MagicMock()
                with patch.object(gmail,"config",cfg),patch.object(gmail,"connect",return_value=server),patch("sys.stdin",io.StringIO(json.dumps(msg))):
                    gmail.send()
                email=server.__enter__.return_value.send_message.call_args.args[0]
                from email import policy, message_from_bytes
                email=message_from_bytes(email.as_bytes(),policy=policy.default)
                icons=[part for part in email.walk() if part.get_content_type()=="image/png"]
                self.assertEqual(len(icons),1)
                self.assertEqual(icons[0].get_content_disposition(),"inline")
                self.assertTrue(icons[0].get_payload(decode=True).startswith(b"\x89PNG"))
                self.assertIn("cid:"+icons[0]["Content-ID"][1:-1],email.get_body(preferencelist=("html",)).get_content())
                self.assertIn("Password setup" if setup else "Email verification",email["Subject"])
                self.assertNotIn(msg["code"],email["Subject"])
                for kind in ["html","plain"]:
                    body=email.get_body(preferencelist=(kind,)).get_content()
                    for value in [msg["code"],"03:35:00 PM IST","Finish setup" if setup else "Request access"]:
                        self.assertIn(value,body)
if __name__=="__main__":unittest.main()
