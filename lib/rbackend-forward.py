#!/usr/bin/env python3
# Kept to Python 3.9: launchd runs this with macOS's /usr/bin/python3 on both Macs.
import asyncio
import os
import sys
import time

USAGE = """usage: rbackend-forward.py <ports-dir> <target-host> <bind-host>...

Forwards every port listed in the files in <ports-dir> to the same port on
<target-host>, re-reading the directory every few seconds."""

RESCAN_SECONDS = 2
CONNECT_TIMEOUT_SECONDS = 10


def log(message):
    print(f"{time.strftime('%F %T')} {message}", file=sys.stderr, flush=True)


def wanted_ports(ports_dir):
    ports = set()
    try:
        names = os.listdir(ports_dir)
    except FileNotFoundError:
        return ports
    for name in names:
        try:
            with open(os.path.join(ports_dir, name)) as f:
                ports.update(int(p) for p in f.read().split() if p.isdigit())
        except OSError:
            continue
    return ports


async def pipe(reader, writer):
    try:
        while True:
            data = await reader.read(65536)
            if not data:
                break
            writer.write(data)
            await writer.drain()
        if writer.can_write_eof():
            writer.write_eof()
    except OSError:
        pass


async def handle(target, port, client_reader, client_writer):
    try:
        upstream_reader, upstream_writer = await asyncio.wait_for(
            asyncio.open_connection(target, port), CONNECT_TIMEOUT_SECONDS
        )
    except (OSError, asyncio.TimeoutError):
        client_writer.close()
        return
    await asyncio.gather(
        pipe(client_reader, upstream_writer), pipe(upstream_reader, client_writer)
    )
    upstream_writer.close()
    client_writer.close()


async def main(ports_dir, target, binds):
    servers = {}
    failing = {}
    while True:
        want = wanted_ports(ports_dir)
        for port in set(servers) - want:
            servers.pop(port).close()
            log(f"stopped {port}")
        for port in want - set(servers):
            try:
                servers[port] = await asyncio.start_server(
                    lambda r, w, p=port: handle(target, p, r, w), host=binds, port=port
                )
            except OSError as e:
                # Logged once per distinct error, since this retries every rescan.
                if failing.get(port) != str(e):
                    failing[port] = str(e)
                    log(f"cannot listen on {port}: {e}")
                continue
            failing.pop(port, None)
            log(f"forwarding {port} -> {target}:{port}")
        for port in set(failing) - want:
            del failing[port]
        await asyncio.sleep(RESCAN_SECONDS)


if __name__ == "__main__":
    if len(sys.argv) < 4:
        sys.exit(USAGE)
    asyncio.run(main(sys.argv[1], sys.argv[2], sys.argv[3:]))
