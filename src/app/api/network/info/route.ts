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
    if (defaultInterface) {
      try {
        // 尝试获取默认接口的IPv6前缀
        const { stdout: ipv6Stdout } = await execPromise(`ip -6 addr show ${defaultInterface} | grep 'inet6' | grep -v 'temporary' | grep -v 'deprecated' | awk '{print $2}'`);
        ipv6Prefixes = ipv6Stdout.trim().split('\n').filter(Boolean).map(ip => {
          // 如果是公网IPv6地址，保留前缀
          if (!ip.startsWith('fe80:') && !ip.startsWith('::1/')) {
            const parts = ip.split('/');
            if (parts.length === 2) {
              const ipv6 = parts[0];
              const prefixLength = parts[1];
              
              // 从IPv6地址中提取前缀部分（前64位）
              if (parseInt(prefixLength) <= 64) {
                // 如果前缀长度小于等于64，使用当前前缀
                const ipParts = ipv6.split(':');
                // 保留适当数量的部分构成前缀
                const prefixParts = ipParts.slice(0, 4);
                return prefixParts.join(':') + '::/64';
              }
            }
          }
          return null;
        }).filter((prefix): prefix is string => prefix !== null);
      } catch (error) {
        console.error('获取IPv6前缀时出错:', error);
      }
    }
    
    // 获取公网IPv4地址
    let publicIPv4 = '';
    try {
      const { stdout: ipv4Stdout } = await execPromise("hostname -I | awk '{print $1}'");
      publicIPv4 = ipv4Stdout.trim();
      
      // 检查是否是内网IP
      const isPrivate = (ip: string): boolean => {
        return /^(10\.|192\.168\.|172\.(1[6-9]|2[0-9]|3[0-1])\.|127\.)/.test(ip);
      };
      
      if (isPrivate(publicIPv4)) {
        // 尝试获取公网IP
        try {
          const { stdout: externalIpStdout } = await execPromise("curl -s https://api.ipify.org || curl -s http://ifconfig.me || curl -s http://ipinfo.io/ip");
          if (externalIpStdout.trim()) {
            publicIPv4 = externalIpStdout.trim();
          }
        } catch (e) {
          // 忽略外部IP获取错误
        }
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