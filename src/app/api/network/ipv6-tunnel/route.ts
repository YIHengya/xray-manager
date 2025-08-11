import { NextResponse } from 'next/server';
import { exec } from 'child_process';
import { promisify } from 'util';
import fs from 'fs/promises';
import { existsSync } from 'fs';

const execPromise = promisify(exec);

const NETPLAN_TUNNEL_PATH = '/etc/netplan/99-he-tunnel.yaml';

function sanitizeIPv4(ip: string): boolean {
  return /^\d{1,3}(?:\.\d{1,3}){3}$/.test(ip);
}

function sanitizeIPv6(ip: string): boolean {
  // Very loose IPv6 validation; we only allow hex, colon, and optional /prefix
  return /^[0-9a-fA-F:]+(?:\/\d{1,3})?$/.test(ip) && ip.includes(':');
}

function ensureIPv6WithPrefix(ipv6: string, fallbackPrefixLength = 64): string {
  if (ipv6.includes('/')) return ipv6;
  return `${ipv6}/${fallbackPrefixLength}`;
}

function buildNetplanYaml(params: { remote: string; local: string; clientIPv6: string; serverIPv6: string; }): string {
  const client = ensureIPv6WithPrefix(params.clientIPv6, 64);
  const yaml = `network:\n  version: 2\n  tunnels:\n    he-ipv6:\n      mode: sit\n      remote: ${params.remote}\n      local: ${params.local}\n      addresses:\n        - "${client}"\n      routes:\n        - to: default\n          via: "${params.serverIPv6}"\n`;
  return yaml;
}

export async function GET() {
  try {
    const enabled = existsSync(NETPLAN_TUNNEL_PATH);
    let content = '';
    if (enabled) {
      try {
        content = await fs.readFile(NETPLAN_TUNNEL_PATH, 'utf-8');
      } catch (_) {}
    }

    // Probe interface status
    let ifaceUp = false;
    let defaultV6 = '';
    let tunnelClientIPv6 = '';
    let tunnelPrefix64 = '';
    try {
      const { stdout } = await execPromise('ip -6 addr show he-ipv6');
      ifaceUp = stdout.trim().length > 0;
      // Parse first global inet6
      try {
        const { stdout: v6addrs } = await execPromise("ip -6 addr show he-ipv6 | grep 'inet6' | grep -v 'fe80' | awk '{print $2}' | head -n 1");
        tunnelClientIPv6 = v6addrs.trim();
        if (tunnelClientIPv6) {
          const base = tunnelClientIPv6.split('/')[0];
          const parts = base.split(':');
          if (parts.length >= 4) {
            tunnelPrefix64 = parts.slice(0, 4).join(':') + '::/64';
          }
        }
      } catch (_) {}
    } catch (_) {
      ifaceUp = false;
    }
    try {
      const { stdout } = await execPromise("ip -6 route | grep '^default' | awk '{print $3}' | head -n 1");
      defaultV6 = stdout.trim();
    } catch (_) {}

    return NextResponse.json({
      enabled,
      content,
      ifaceUp,
      defaultV6,
      tunnelClientIPv6,
      tunnelPrefix64
    });
  } catch (error) {
    return NextResponse.json({ message: '查询隧道状态失败', error: String(error) }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();

    // 方案一：直接接受完整 YAML
    if (typeof body.yaml === 'string' && body.yaml.trim().length > 0) {
      const yamlContent = body.yaml.trim();
      // 最低限度校验
      if (!yamlContent.includes('network:') || !yamlContent.includes('tunnels:')) {
        return NextResponse.json({ message: '提供的 YAML 不包含必要的字段（network/tunnels）' }, { status: 400 });
      }
      await fs.writeFile(NETPLAN_TUNNEL_PATH, yamlContent + (yamlContent.endsWith('\n') ? '' : '\n'), { encoding: 'utf-8' });
      try {
        await execPromise('sudo netplan apply');
      } catch (_) {
        await execPromise('netplan apply');
      }
      let ifaceUp = false;
      try {
        const { stdout } = await execPromise('ip -6 addr show he-ipv6');
        ifaceUp = stdout.trim().length > 0;
      } catch (_) {}
      return NextResponse.json({ message: '隧道 YAML 已应用', ifaceUp });
    }

    // 方案二：字段化输入
    const { remote, local, clientIPv6, serverIPv6 } = body;

    if (!remote || !local || !clientIPv6 || !serverIPv6) {
      return NextResponse.json({ message: '缺少必要参数: remote, local, clientIPv6, serverIPv6' }, { status: 400 });
    }

    if (!sanitizeIPv4(remote)) {
      return NextResponse.json({ message: 'remote IPv4 格式不正确' }, { status: 400 });
    }
    if (!sanitizeIPv4(local)) {
      return NextResponse.json({ message: 'local IPv4 格式不正确' }, { status: 400 });
    }
    if (!sanitizeIPv6(clientIPv6)) {
      return NextResponse.json({ message: 'clientIPv6 格式不正确' }, { status: 400 });
    }
    if (!sanitizeIPv6(serverIPv6)) {
      return NextResponse.json({ message: 'serverIPv6 格式不正确' }, { status: 400 });
    }

    const yaml = buildNetplanYaml({ remote, local, clientIPv6, serverIPv6 });

    // Write YAML
    await fs.writeFile(NETPLAN_TUNNEL_PATH, yaml, { encoding: 'utf-8' });

    // Apply netplan
    try {
      await execPromise('sudo netplan apply');
    } catch (e) {
      // Try without sudo if sudo failed
      try {
        await execPromise('netplan apply');
      } catch (e2) {
        return NextResponse.json({ message: '应用 netplan 失败', error: String(e2) }, { status: 500 });
      }
    }

    // Verify
    let ifaceUp = false;
    try {
      const { stdout } = await execPromise('ip -6 addr show he-ipv6');
      ifaceUp = stdout.trim().length > 0;
    } catch (_) {}

    return NextResponse.json({ message: '隧道已创建并应用', ifaceUp });
  } catch (error) {
    return NextResponse.json({ message: '创建隧道失败', error: String(error) }, { status: 500 });
  }
}

export async function DELETE() {
  try {
    if (existsSync(NETPLAN_TUNNEL_PATH)) {
      await fs.unlink(NETPLAN_TUNNEL_PATH);
    }

    try {
      await execPromise('sudo netplan apply');
    } catch (_) {
      await execPromise('netplan apply');
    }

    return NextResponse.json({ message: '隧道配置已移除' });
  } catch (error) {
    return NextResponse.json({ message: '删除隧道失败', error: String(error) }, { status: 500 });
  }
} 