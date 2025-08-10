import { NextResponse } from 'next/server';
import crypto from 'crypto';

// 随机生成IPv6地址
function generateRandomIPv6(prefix: string, count: number): string[] {
  const addresses: string[] = [];
  const prefixParts = prefix.split('::')[0]; // 获取前缀部分
  
  for (let i = 0; i < count; i++) {
    // 生成随机的接口ID (16字节)
    const bytes = crypto.randomBytes(16);
    const hexParts = [];
    
    // 将字节转换为4个16位十六进制块
    for (let j = 0; j < 16; j += 2) {
      const hex = bytes.readUInt16BE(j).toString(16).padStart(4, '0');
      hexParts.push(hex);
    }
    
    // 构建完整的IPv6地址
    const interfaceId = hexParts.join(':');
    addresses.push(`${prefixParts}:${interfaceId}`);
  }
  
  return addresses;
}

export async function POST(request: Request) {
  try {
    const { prefix, count, interface: networkInterface } = await request.json();
    
    if (!prefix || !count || !networkInterface) {
      return NextResponse.json(
        { message: '缺少必要参数' },
        { status: 400 }
      );
    }

    // 验证IPv6前缀格式
    if (!prefix.includes('::') || !prefix.includes('/')) {
      return NextResponse.json(
        { message: 'IPv6前缀格式无效，应为类似 2001:db8::/64 的格式' },
        { status: 400 }
      );
    }

    // 验证网卡名称
    if (!/^[a-zA-Z0-9]+$/.test(networkInterface)) {
      return NextResponse.json(
        { message: '网卡名称无效' },
        { status: 400 }
      );
    }

    // 限制生成数量
    const safeCount = Math.min(Math.max(1, Number(count)), 100);
    
    // 生成IPv6地址
    const addresses = generateRandomIPv6(prefix, safeCount);
    
    // 构建命令
    const commands = addresses.map(addr => 
      `sudo ip addr add ${addr}${prefix.split('::')[1] || '/64'} dev ${networkInterface}`
    ).join(';');
    
    return NextResponse.json({
      message: '生成成功',
      addresses,
      commands
    });
  } catch (error) {
    console.error('Error generating IPv6 addresses:', error);
    return NextResponse.json(
      { message: '生成IPv6地址失败', error: String(error) },
      { status: 500 }
    );
  }
} 