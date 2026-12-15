"""SES receipt rule: private S3 action followed by Lambda. No raw email logging."""
import hashlib
import hmac
import json
import os
import time
import urllib.request
from email import policy
from email.parser import BytesParser


def message(ses, raw):
    receipt = ses["receipt"]
    recipients = receipt["recipients"]
    if len(recipients) != 1 or any(receipt.get(k, {}).get("status") != "PASS" for k in
                                   ("spamVerdict", "virusVerdict", "dkimVerdict", "dmarcVerdict")):
        return None
    if len(raw) > 10_000_000:
        return None
    parsed = BytesParser(policy=policy.default).parsebytes(raw)
    if len(parsed.get_all("From", [])) != 1 or len(parsed["From"].addresses) != 1 or parsed["From"].defects:
        return None
    sender = parsed["From"].addresses[0].addr_spec.lower()
    if sender != ses["mail"]["source"].lower():
        return None
    body = parsed.get_body(preferencelist=("plain", "html"))
    if not body or body.is_attachment():
        return None
    return {"to": recipients[0], "from": sender, "authenticated": True,
            "messageId": str(parsed.get("Message-ID") or ses["mail"]["messageId"]),
            "subject": str(parsed.get("Subject", ""))[:300],
            "html" if body.get_content_subtype() == "html" else "text": body.get_content()[:30000]}


def handler(event, context):
    import boto3
    s3 = boto3.client("s3")
    bucket = os.environ["MAIL_BUCKET"]
    for record in event["Records"]:
        if record.get("eventSource") != "aws:ses":
            raise ValueError("Unexpected source")
        ses = record["ses"]
        key = "inbound/" + ses["mail"]["messageId"]
        obj = s3.get_object(Bucket=bucket, Key=key)
        data = message(ses, obj["Body"].read(10_000_001))
        if data:
            raw = json.dumps(data, ensure_ascii=False).encode()
            stamp = str(int(time.time()))
            signature = hmac.new(os.environ["PROPERTY_MAIL_SECRET"].encode(),
                                 stamp.encode() + b"." + raw, hashlib.sha256).hexdigest()
            url = os.environ["PROPERTY_MAIL_URL"]
            if not url.startswith("https://"):
                raise ValueError("HTTPS required")
            request = urllib.request.Request(url, raw, {"Content-Type": "application/json",
                                                       "X-Time": stamp, "X-Signature": signature})
            with urllib.request.urlopen(request, timeout=12) as response:
                if response.status != 202:
                    raise RuntimeError("Property Inbox unavailable")
        s3.delete_object(Bucket=bucket, Key=key)
