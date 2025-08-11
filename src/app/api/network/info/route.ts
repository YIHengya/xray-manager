import { NextResponse } from 'next/server';
import { exec } from 'child_process';
import { promisify } from 'util';

const execPromise = promisify(exec);

// 获取系统网络信息
export async function GET() {
  try {
    // 获取网络接口列表
    const { stdout: ifaceStdout } = await execPromise("ip link show | grep -v 'lo:' | grep 'state' | awk -F': ' '{print $2}' | cut -d '@' -f1");
    const networkInterfaces = ifaceStdout.trim().split('\n').filter(Boolean);
    
    // 获取默认网络接口
    const { stdout: defaultIfaceStdout } = await execPromise("ip route | grep default | awk '{print $5}' | head -n 1");
    const defaultInterface = defaultIfaceStdout.trim() || (networkInterfaces.length > 0 ? networkInterfaces[0] : '');
    
    // 获取IPv6前缀
    let ipv6Prefixes: string[] = [];
    const addPrefixesFromInterface = async (iface: string) => {
      try {
        const { stdout: ipv6Stdout } = await execPromise(`ip -6 addr show ${iface} | grep 'inet6' | grep -v 'temporary' | grep -v 'deprecated' | awk '{print $2}'`);
        const prefixes = ipv6Stdout.trim().split('\n').filter(Boolean).map(ip => {
          if (!ip.startsWith('fe80:') && !ip.startsWith('::1/')) {
            const parts = ip.split('/');
            if (parts.length === 2) {
              const ipv6 = parts[0];
              const prefixLength = parts[1];
              if (parseInt(prefixLength) <= 64) {
                const ipParts = ipv6.split(':');
                const prefixParts = ipParts.slice(0, 4);
                return prefixParts.join(':') + '::/64';
              }
            }
          }
          return null;
        }).filter((p): p is string => p !== null);
        ipv6Prefixes.push(...prefixes);
      } catch (_) {}
    };

    if (defaultInterface) {
      await addPrefixesFromInterface(defaultInterface);
    }

    // 追加 he-ipv6 接口的前缀（如存在）
    if (networkInterfaces.includes('he-ipv6')) {
      await addPrefixesFromInterface('he-ipv6');
    } else {
      // 即使未在列表中，也尝试探测
      try {
        await execPromise('ip link show he-ipv6');
        await addPrefixesFromInterface('he-ipv6');
      } catch (_) {}
    }

    // 去重
    ipv6Prefixes = Array.from(new Set(ipv6Prefixes));
    
    // 获取公网IPv4地址
    let publicIPv4 = '';
    try {
      const { stdout: ipv4Stdout } = await execPromise("hostname -I | awk '{print $1}'");
      publicIPv4 = ipv4Stdout.trim();
      const isPrivate = (ip: string): boolean => {
        return /^(10\.|192\.168\.|172\.(1[6-9]|2[0-9]|3[0-1])\.|127\.)/.test(ip);
      };
      if (isPrivate(publicIPv4)) {
        try {
          const { stdout: externalIpStdout } = await execPromise('curl -s https://api.ipify.org || curl -s http://ifconfig.me || curl -s http://ipinfo.io/ip');
          if (externalIpStdout.trim()) publicIPv4 = externalIpStdout.trim();
        } catch (_) {}
      }
    } catch (error) {
      console.error('获取IPv4地址时出错:', error);
    }
    
    return NextResponse.json({
      networkInterfaces,
      defaultInterface,
      ipv6Prefixes,
      publicIPv4
    });
  } catch (error) {
    console.error('获取系统网络信息失败:', error);
    return NextResponse.json(
      { message: '获取系统网络信息失败', error: String(error) },
      { status: 500 }
    );
  }
} 