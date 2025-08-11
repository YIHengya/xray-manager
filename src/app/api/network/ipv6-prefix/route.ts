import { NextResponse } from 'next/server';
import crypto from 'crypto';

// 随机生成IPv6地址
function generateRandomIPv6(prefix: string, count: number): string[] {
  const addresses: string[] = [];
  
  // 正确处理IPv6前缀
  let prefixParts = prefix;
  let prefixLength = '/64'; // 默认前缀长度
  
  // 提取前缀长度
  if (prefix.includes('/')) {
    const parts = prefix.split('/');
    prefixParts = parts[0];
    prefixLength = `/${parts[1]}`;
  }
  
  // 移除末尾的 ::
  if (prefixParts.endsWith('::')) {
    prefixParts = prefixParts.slice(0, -2);
  }
  
  for (let i = 0; i < count; i++) {
    // 生成随机的接口ID (16字节)
    const bytes = crypto.randomBytes(16);
    const hexParts = [];
    
    // 将字节转换为8个16位十六进制块
    for (let j = 0; j < 16; j += 2) {
      const hex = bytes.readUInt16BE(j).toString(16).padStart(4, '0');
      hexParts.push(hex);
    }
    
    // 计算前缀中已有多少组
    const prefixGroups = prefixParts.split(':').length;
    
    // 确保总共只有8组，使用所需数量的随机值组
    const neededGroups = 8 - prefixGroups;
    const usedHexParts = hexParts.slice(0, neededGroups);
    
    // 构建最终地址
    addresses.push(`${prefixParts}:${usedHexParts.join(':')}`);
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
    if (!prefix.includes(':')) {
      return NextResponse.json(
        { message: 'IPv6前缀格式无效，应为类似 2001:db8::/64 的格式' },
        { status: 400 }
      );
    }

    // 放宽网卡名称校验，允许常见字符（字母数字、-、_、.、:）
    if (!/^[a-zA-Z0-9._:-]+$/.test(networkInterface)) {
      return NextResponse.json(
        { message: '网卡名称无效' },
        { status: 400 }
      );
    }

    // 限制生成数量
    const safeCount = Math.min(Math.max(1, Number(count)), 100);
    
    // 生成IPv6地址
    const addresses = generateRandomIPv6(prefix, safeCount);
    
    // 提取前缀长度
    let prefixLength = '/64'; // 默认前缀长度
    if (prefix.includes('/')) {
      prefixLength = `/${prefix.split('/')[1]}`;
    }
    
    // 构建命令
    const commands = addresses.map(addr => 
      `sudo ip addr add ${addr}${prefixLength} dev ${networkInterface}`
    );
    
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