import unittest
from scripts.property_mail import message


class MailTest(unittest.TestCase):
    def test_envelope_and_attachment(self):
        receipt = {key: {"status": "PASS"} for key in
                   ("spamVerdict", "virusVerdict", "dkimVerdict", "dmarcVerdict")}
        receipt["recipients"] = ["property-test@example.org"]
        ses = {"receipt": receipt, "mail": {"source": "me@example.org", "messageId": "test"}}
        raw = b"""From: Me <me@example.org>
To: supplier@example.org
Subject: Order
Content-Type: multipart/mixed; boundary=xx

--xx
Content-Type: text/plain

Please supply LPG
--xx
Content-Type: text/plain
Content-Disposition: attachment

private attachment
--xx--
"""
        result = message(ses, raw)
        self.assertEqual(result["to"], receipt["recipients"][0])
        self.assertNotIn("attachment", result["text"])
        self.assertIsNone(message(ses, raw.replace(b"Me <me@", b"Other <other@")))
        receipt["dmarcVerdict"]["status"] = "FAIL"
        self.assertIsNone(message(ses, raw))
