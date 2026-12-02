# Packet anatomy

One STRATUM message is 25 bytes, played as about 3 s of sound. This page takes one real packet apart byte by byte, so
anyone can check an implementation against it. The rules are in the [packet design](intent/packet/packet-design.md)
(version 3, on air today) and the [packet v4 design](intent/codec4/codec4-design.md) (designed, not built).

## Version 3: a worked example

An "I am OK" from member 7 at level 5, sector D (sector number 3), power on. The family's six words are the test words
below: never use them for a real family. Sent at Unix minute 29,000,000 (2025-02-19 21:20 UTC) with nonce `0xabcdef`
and 3 hops left.

`src/core/packet/codec.test.ts` reads the block below: encoding the inputs must give `packet`, decoding `packet` must
give the payload back, and every other line must match the bytes and keys it names. Values are hexadecimal bytes
unless the line says otherwise.

```vector v3
words      abandon ability able about above absent
minute     29000000
nonce      ab cd ef
hops       3
type       0
member     7
code       0
level      5
sector     3
flags      1
value      0
packet     30 81 40 ab cd ef 72 fb 3d de 70 c0 ee b8 ad c8 03 9d 5c 58 cf 3e b1 c8 c7
Ktag       42 2c 1e d3 ff 8d 8b c2 77 b5 4f 97 27 35 6d 3c 46 3f 46 68 35 be 62 2a d1 39 fd cb d8 2a 27 e6
Kenc       a9 0a d1 f4 f6 05 91 64 dc 77 ba d7 c1 65 d2 b0 18 16 0e e0 f0 f0 7c 75 9a a6 6a b5 e1 45 58 e9
Kmac       c1 ab af a8 95 60 e6 2b 2d b7 a9 e0 5d c5 61 7f b0 f2 a3 50 fc 80 5c 79 9b 9c b5 fb 0e 73 ab 88
M          01 ba 81 40
tag        72 fb 3d de
keystream  77 c0 bd b9 ad c8
plain      07 00 53 01 00 00
mac        9d 5c 58 cf 3e b1 c8 c7
```

**Keys.** HKDF-SHA-256 over the UTF-8 words, salt `STRATUM-v3`, info `tag`, `enc` and `mac`, gives the three 32-byte
keys `Ktag`, `Kenc` and `Kmac`. `M` is the full Unix minute as 4 bytes, big-endian.

| Bytes | Hex | Field | How it is made |
| --- | --- | --- | --- |
| 0 | `30` | version and type | version 3 in the high 4 bits, type 0 (OK) in the low 4 bits |
| 1 to 2 | `81 40` | minute counter | the low 16 bits of the minute: 29,000,000 mod 65,536 = 0x8140 |
| 3 to 5 | `ab cd ef` | nonce | from the sender's secure random source, never repeated within a minute |
| 6 to 9 | `72 fb 3d de` | group tag | the first 4 bytes of HMAC-SHA-256(`Ktag`, `M`); it changes every minute |
| 10 to 15 | `70 c0 ee b8 ad c8` | payload, encrypted | `plain` XOR `keystream`, the first 6 bytes of HMAC-SHA-256(`Kenc`, byte 0, `M`, nonce) |
| 16 | `03` | hops left | outside the MAC, so a relay lowers it without the keys |
| 17 to 24 | `9d 5c 58 cf 3e b1 c8 c7` | MAC | the first 8 bytes of HMAC-SHA-256(`Kmac`, `M`, bytes 0 to 15) |

The plain payload `07 00 53 01 00 00` reads: member 7, code 0 (I am OK), level 5 in the high 4 bits and sector 3 in the
low 4 bits of `53`, flags 1 (power on), value 0.

What a listener without the words learns: that a STRATUM packet was sent, its type (an OK), the minute, the nonce and
how many hops it has left. The group tag changes every minute, so it does not tell one family from another. Version 4
seals the type too.
