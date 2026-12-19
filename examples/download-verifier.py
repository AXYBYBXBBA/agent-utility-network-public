#!/usr/bin/env python3
# SPDX-License-Identifier: MIT
"""Download the already published offline verifier ZIP; verify its pinned SHA-256.
No tool execution, payment, extraction or overwrite. Python standard library only.
Run: python examples/download-verifier.py
"""
import hashlib
from pathlib import Path
from urllib.request import urlopen

URL = "https://agents.datenschaz.de/_cdn/static/dce4cb7d-9d14-4880-9c19-4d6839b421a9-aun-offline-verifier-0.3.0-public.zip"
SHA256 = "cc81fad684023802405525744af1905158f4bcd8e2484ad8cae8bfb992015353"
SIZE = 213063
OUTPUT = Path("aun-offline-verifier-0.3.0-public.zip")

def verify(data):
    if len(data) != SIZE or hashlib.sha256(data).hexdigest() != SHA256:
        raise ValueError("Archive size or SHA-256 mismatch; nothing saved.")
    return data

def main():
    if OUTPUT.exists():
        raise FileExistsError(f"Refusing to overwrite {OUTPUT}")
    with urlopen(URL, timeout=30) as response:
        data = verify(response.read(SIZE + 1))
    with OUTPUT.open("xb") as target:
        target.write(data)
    print(f"SHA-256 matches: {OUTPUT}")
    print("Inspect the archive and read its license before extracting or executing.")

if __name__ == "__main__":
    main()
