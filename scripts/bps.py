#!/usr/bin/env python3
"""Create or apply a BPS patch. Used to ship Emerald co-op changes without ROM bytes."""

from __future__ import annotations

import sys
import zlib


def encode_varint(value: int) -> bytes:
    out = bytearray()
    while True:
        piece = value & 0x7F
        value >>= 7
        if value == 0:
            out.append(0x80 | piece)
            return bytes(out)
        out.append(piece)
        value -= 1


def decode_varint(data: bytes, offset: int) -> tuple[int, int]:
    value = 0
    shift = 1
    while True:
        if offset >= len(data):
            raise ValueError("truncated BPS varint")
        byte = data[offset]
        offset += 1
        value += (byte & 0x7F) * shift
        if byte & 0x80:
            return value, offset
        shift <<= 7
        value += shift


def _signed_varint(value: int) -> bytes:
    if value < 0:
        return encode_varint(((-value) << 1) | 1)
    return encode_varint(value << 1)


def create_bps(source: bytes, target: bytes) -> bytes:
    """Delta BPS. Shifted ROM bytes are copied from the source instead of stored whole."""
    index: dict[int, list[int]] = {}
    if len(source) >= 4:
        for offset in range(0, len(source) - 3):
            key = int.from_bytes(source[offset : offset + 4], "little")
            bucket = index.get(key)
            if bucket is None:
                index[key] = [offset]
            elif len(bucket) < 8:
                bucket.append(offset)

    patch = bytearray(b"BPS1")
    patch += encode_varint(len(source))
    patch += encode_varint(len(target))
    patch += encode_varint(0)

    out = 0
    source_rel = 0
    target_len = len(target)
    source_len = len(source)

    def emit_source_read(length: int) -> None:
        patch.extend(encode_varint(((length - 1) << 2) | 0))

    def emit_target_read(start: int, length: int) -> None:
        patch.extend(encode_varint(((length - 1) << 2) | 1))
        patch.extend(target[start : start + length])

    def emit_source_copy(length: int, source_offset: int) -> None:
        nonlocal source_rel
        patch.extend(encode_varint(((length - 1) << 2) | 2))
        patch.extend(_signed_varint(source_offset - source_rel))
        source_rel = source_offset + length

    while out < target_len:
        if out < source_len and source[out] == target[out]:
            start = out
            out += 1
            while out < target_len and out < source_len and source[out] == target[out]:
                out += 1
            emit_source_read(out - start)
            continue

        best_len = 0
        best_off = 0
        if out + 4 <= target_len:
            key = int.from_bytes(target[out : out + 4], "little")
            for candidate in index.get(key, ()):
                length = 0
                limit = min(source_len - candidate, target_len - out)
                while length < limit and source[candidate + length] == target[out + length]:
                    length += 1
                if length > best_len:
                    best_len = length
                    best_off = candidate
        if best_len >= 8:
            emit_source_copy(best_len, best_off)
            out += best_len
            continue

        start = out
        out += 1
        while out < target_len:
            if out < source_len and source[out] == target[out]:
                break
            if out + 8 <= target_len:
                key = int.from_bytes(target[out : out + 4], "little")
                found = False
                for candidate in index.get(key, ()):
                    if source[candidate : candidate + 8] == target[out : out + 8]:
                        found = True
                        break
                if found:
                    break
            out += 1
        emit_target_read(start, out - start)

    patch += zlib.crc32(source).to_bytes(4, "little")
    patch += zlib.crc32(target).to_bytes(4, "little")
    patch += zlib.crc32(patch).to_bytes(4, "little")
    return bytes(patch)


def apply_bps(source: bytes, patch: bytes) -> bytes:
    if patch[:4] != b"BPS1":
        raise ValueError("not a BPS patch")
    if zlib.crc32(patch[:-4]) != int.from_bytes(patch[-4:], "little"):
        raise ValueError("BPS patch CRC mismatch")
    offset = 4
    source_size, offset = decode_varint(patch, offset)
    target_size, offset = decode_varint(patch, offset)
    metadata_size, offset = decode_varint(patch, offset)
    offset += metadata_size
    if source_size != len(source):
        raise ValueError("BPS source size mismatch")
    if zlib.crc32(source) != int.from_bytes(patch[-12:-8], "little"):
        raise ValueError("BPS source CRC mismatch")

    output = bytearray()
    source_rel = 0
    target_rel = 0
    end = len(patch) - 12
    while offset < end:
        command, offset = decode_varint(patch, offset)
        action = command & 3
        length = (command >> 2) + 1
        if action == 0:
            output += source[len(output) : len(output) + length]
        elif action == 1:
            output += patch[offset : offset + length]
            offset += length
        elif action == 2:
            delta, offset = decode_varint(patch, offset)
            source_rel += -(delta >> 1) if delta & 1 else (delta >> 1)
            output += source[source_rel : source_rel + length]
            source_rel += length
        elif action == 3:
            delta, offset = decode_varint(patch, offset)
            target_rel += -(delta >> 1) if delta & 1 else (delta >> 1)
            for _ in range(length):
                output.append(output[target_rel])
                target_rel += 1
        else:
            raise ValueError("bad BPS action")
    if len(output) != target_size:
        raise ValueError("BPS target size mismatch")
    if zlib.crc32(output) != int.from_bytes(patch[-8:-4], "little"):
        raise ValueError("BPS target CRC mismatch")
    return bytes(output)


def main() -> int:
    if len(sys.argv) != 5 or sys.argv[1] not in {"create", "apply"}:
        print("usage: bps.py create <source> <target> <patch>", file=sys.stderr)
        print("       bps.py apply <source> <patch> <target>", file=sys.stderr)
        return 2
    if sys.argv[1] == "create":
        source = open(sys.argv[2], "rb").read()
        target = open(sys.argv[3], "rb").read()
        open(sys.argv[4], "wb").write(create_bps(source, target))
        return 0
    source = open(sys.argv[2], "rb").read()
    patch = open(sys.argv[3], "rb").read()
    open(sys.argv[4], "wb").write(apply_bps(source, patch))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
