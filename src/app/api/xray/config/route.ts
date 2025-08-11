import { NextResponse } from 'next/server';
import { exec } from 'child_process';
import { promisify } from 'util';
import fs from 'fs/promises';
import { randomUUID } from 'crypto';
import crypto from 'crypto';

const execPromise = promisify(exec);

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
    const { type, startPort, socksUsername, socksPassword, uuid, wsPath, ipv6Prefix, ipv6Count, networkInterface } = await request.json();
    
    // 验证必要参数
    if (!type || !startPort) {
      return NextResponse.json(
        { message: '缺少必要参数' },
        { status: 400 }
      );
    }
    
    // 验证代理类型
    if (type !== 'socks' && type !== 'vmess') {
      return NextResponse.json(
        { message: '无效的代理类型，只支持socks和vmess' },
        { status: 400 }
      );
    }
    
    // 验证端口
    const port = Number(startPort);
    if (isNaN(port) || port < 1 || port > 65535) {
      return NextResponse.json(
        { message: '无效的端口号' },
        { status: 400 }
      );
    }
    
    // 根据类型验证参数
    if (type === 'socks') {
      if (!socksUsername || !socksPassword) {
        return NextResponse.json(
          { message: 'SOCKS模式需要提供账号和密码' },
          { status: 400 }
        );
      }
    } else if (type === 'vmess') {
      // wsPath必须以/开头
      if (wsPath && !wsPath.startsWith('/')) {
        return NextResponse.json(
          { message: 'WebSocket路径必须以/开头' },
          { status: 400 }
        );
      }
    }
    
    // 获取基本IP地址
    const { stdout: ipOutput } = await execPromise('hostname -I');
    let ipAddresses = ipOutput.trim().split(' ').filter(Boolean);
    
    // 如果提供了IPv6前缀，生成IPv6地址
    let ipv6Addresses: string[] = [];
    let ipv6Commands: string[] = [];
    
    if (ipv6Prefix && networkInterface && ipv6Count) {
      // 确保数值范围合理
      const count = Math.min(Math.max(1, Number(ipv6Count)), 100);
      ipv6Addresses = generateRandomIPv6(ipv6Prefix, count);
      
      // 提取前缀长度
      let prefixLength = '/64'; // 默认前缀长度
      if (ipv6Prefix.includes('/')) {
        prefixLength = `/${ipv6Prefix.split('/')[1]}`;
      }
      
      // 生成IPv6配置命令
      ipv6Commands = ipv6Addresses.map(addr => 
        `sudo ip addr add ${addr}${prefixLength} dev ${networkInterface}`
      );
      
      // 使用生成的IPv6地址作为主要地址列表
      // 仅使用IPv6地址，不再混合IPv4和IPv6
      ipAddresses = [...ipv6Addresses];
    }
    
    // 生成配置内容
    let configContent = '';
    const finalUuid = uuid || randomUUID();
    const finalWsPath = wsPath || '/ws';
    
    // 添加日志配置
    configContent += `[log]\n`;
    configContent += `loglevel = "warning"\n\n`;
    
    for (let i = 0; i < ipAddresses.length; i++) {
      const currentIp = ipAddresses[i];
      const isIpv6 = currentIp.includes(':');
      const currentPort = port + i;
      
      configContent += `[[inbounds]]\n`;
      configContent += `port = ${currentPort}\n`;
      configContent += `protocol = "${type}"\n`;
      configContent += `tag = "tag_${i + 1}"\n`;
      
      // 添加监听地址
      if (isIpv6) {
        configContent += `listen = "${currentIp}"\n`; // 明确绑定到IPv6地址
      }
      
      configContent += `[inbounds.settings]\n`;
      
      if (type === 'socks') {
        configContent += `auth = "password"\n`;
        configContent += `udp = true\n`;
        // 移除 ip = "${currentIp}" 行，因为已经使用listen属性指定了
        configContent += `[[inbounds.settings.accounts]]\n`;
        configContent += `user = "${socksUsername}"\n`;
        configContent += `pass = "${socksPassword}"\n`;
      } else if (type === 'vmess') {
        configContent += `[[inbounds.settings.clients]]\n`;
        configContent += `id = "${finalUuid}"\n`;
        configContent += `[inbounds.streamSettings]\n`;
        configContent += `network = "ws"\n`;
        configContent += `[inbounds.streamSettings.wsSettings]\n`;
        configContent += `path = "${finalWsPath}"\n\n`;
      }
      
      configContent += `[[outbounds]]\n`;
      // 确保IPv6地址设置sendThrough
      if (isIpv6) {
        configContent += `sendThrough = "${currentIp}"\n`;
      }
      configContent += `protocol = "freedom"\n`;
      configContent += `tag = "tag_${i + 1}"\n\n`;
      
      // 添加高级配置
      if (isIpv6) {
        configContent += `[outbounds.settings]\n`;
        configContent += `domainStrategy = "UseIPv6"\n\n`;
      }
      
      configContent += `[[routing.rules]]\n`;
      configContent += `type = "field"\n`;
      configContent += `inboundTag = ["tag_${i + 1}"]\n`;
      configContent += `outboundTag = "tag_${i + 1}"\n\n\n`;
    }
    
    // 确保配置目录存在
    await execPromise('mkdir -p /etc/xrayL');
    
    // 写入配置文件
    await fs.writeFile('/etc/xrayL/config.toml', configContent);
    
    // 检查Xray是否已安装
    try {
      await execPromise('command -v xrayL');
    } catch (e) {
      // 未安装则安装
      const installResponse = await fetch('/api/xray/install', { method: 'POST' });
      if (!installResponse.ok) {
        throw new Error('Xray安装失败');
      }
    }
    
    // 保存IPv6命令，但不自动执行
    if (ipv6Commands.length > 0) {
      await fs.writeFile('/etc/xrayL/ipv6_commands.txt', ipv6Commands.join('\n'));
    }
    
    // 重启服务
    await execPromise('systemctl restart xrayL.service');
    
    // 保存配置信息
    const configInfo = {
      type,
      startPort: port,
      endPort: port + ipAddresses.length - 1,
      ipAddresses,
      ipv6Commands: ipv6Commands.length > 0 ? ipv6Commands : undefined,
      ...(type === 'socks' 
        ? { socksUsername, socksPassword } 
        : { uuid: finalUuid, wsPath: finalWsPath })
    };
    
    await fs.writeFile('/etc/xrayL/config.json', JSON.stringify(configInfo, null, 2));
    
    return NextResponse.json({
      message: '配置成功应用',
      config: configInfo,
      ipv6Commands,
      needApplyIPv6: ipv6Commands.length > 0
    });
  } catch (error) {
    console.error('配置Xray时出错:', error);
    return NextResponse.json(
      { message: '配置Xray失败', error: String(error) },
      { status: 500 }
    );
  }
} 