import socket
import struct

from django.conf import settings


class ReceiptScannerUnavailable(Exception):
    pass


class InfectedReceipt(Exception):
    pass


def scan_receipt(upload):
    """Send an upload to ClamAV's clamd INSTREAM protocol; fail closed."""
    host = getattr(settings, 'HR_CLAMD_HOST', '')
    port = getattr(settings, 'HR_CLAMD_PORT', 3310)
    timeout = getattr(settings, 'HR_CLAMD_TIMEOUT_SECONDS', 20)
    if not host:
        raise ReceiptScannerUnavailable('Receipt malware scanning is not configured.')

    response = bytearray()
    try:
        with socket.create_connection((host, port), timeout=timeout) as scanner:
            scanner.settimeout(timeout)
            scanner.sendall(b'zINSTREAM\0')
            upload.seek(0)
            for chunk in upload.chunks():
                scanner.sendall(struct.pack('!I', len(chunk)))
                scanner.sendall(chunk)
            scanner.sendall(struct.pack('!I', 0))
            while not response.endswith(b'\0') and len(response) < 4096:
                part = scanner.recv(1024)
                if not part:
                    break
                response.extend(part)
    except (OSError, socket.timeout) as exc:
        raise ReceiptScannerUnavailable('Receipt malware scanner is unavailable.') from exc
    finally:
        upload.seek(0)

    result = bytes(response).decode('utf-8', 'replace').strip('\0\r\n ')
    if result.endswith(' OK'):
        return True
    if result.endswith(' FOUND'):
        raise InfectedReceipt('The receipt was rejected by malware scanning.')
    raise ReceiptScannerUnavailable('Receipt malware scanner did not return a clean result.')
