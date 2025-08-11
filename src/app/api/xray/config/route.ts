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

    // 读取已有的配置（用于复用 IPv6 参数）
    let existingConfig: any = null;
    try {
      const existing = await fs.readFile('/etc/xrayL/config.json', 'utf-8');
      existingConfig = JSON.parse(existing);
    } catch (_) {
      existingConfig = null;
    }
    
    // 计算有效的 IPv6 配置（允许复用已有配置或设置合理默认）
    const providedIpv6Prefix = typeof ipv6Prefix === 'string' && ipv6Prefix.trim() !== '';
    const providedNetworkInterface = typeof networkInterface === 'string' && networkInterface.trim() !== '';
    let effectiveIpv6Prefix: string | undefined = providedIpv6Prefix ? ipv6Prefix : (existingConfig?.ipv6Prefix);
    let effectiveNetworkInterface: string | undefined = providedNetworkInterface ? networkInterface : (existingConfig?.networkInterface);
    let effectiveIpv6Count: number | undefined = (ipv6Count !== undefined && ipv6Count !== null)
      ? Number(ipv6Count)
      : (existingConfig?.ipv6Count !== undefined ? Number(existingConfig.ipv6Count) : undefined);

    // 当只提供了前缀和网卡但未提供数量时，给一个默认数量（优先复用历史，否则 5）
    if (effectiveIpv6Prefix && effectiveNetworkInterface && (effectiveIpv6Count === undefined || isNaN(effectiveIpv6Count))) {
      effectiveIpv6Count = 5;
    }
 
    // 若未提供 IPv6 前缀或网卡，且 he-ipv6 存在，则自动使用隧道参数
    try {
      const { stdout: heLink } = await execPromise('ip -6 addr show he-ipv6');
      const heUp = heLink.trim().length > 0;
      if (heUp) {
        if (!providedNetworkInterface) {
          effectiveNetworkInterface = 'he-ipv6';
        }
        if (!providedIpv6Prefix) {
          try {
            const { stdout: heV6 } = await execPromise("ip -6 addr show he-ipv6 | grep 'inet6' | grep -v 'fe80' | awk '{print $2}' | head -n 1");
            const v6withMask = heV6.trim();
            if (v6withMask) {
              const base = v6withMask.split('/')[0];
              const parts = base.split(':');
              if (parts.length >= 4) {
                effectiveIpv6Prefix = parts.slice(0, 4).join(':') + '::/64';
              }
            }
          } catch (_) {}
        }
        if (effectiveIpv6Prefix && (effectiveIpv6Count === undefined || isNaN(effectiveIpv6Count))) {
          effectiveIpv6Count = 5;
        }
      }
    } catch (_) {}
    
    // 获取基本IP地址
    const { stdout: ipOutput } = await execPromise('hostname -I');
    let ipAddresses = ipOutput.trim().split(' ').filter(Boolean);

    // 区分公网和内网IPv4
    const isPrivateV4 = (ip: string) => /^(10\.|192\.168\.|172\.(1[6-9]|2[0-9]|3[0-1])\.|127\.)/.test(ip);
    const ipv4Addresses = ipAddresses.filter(ip => !ip.includes(':'));
    const publicIPv4 = ipv4Addresses.find(ip => !isPrivateV4(ip));
    const privateIPv4s = ipv4Addresses.filter(isPrivateV4);
    
    // 准备最终使用的地址列表
    let finalAddresses: string[] = [];
    
    // 如果有效IPv6参数齐全，则生成IPv6地址并设置地址列表
    let ipv6Addresses: string[] = [];
    let ipv6Commands: string[] = [];
    
    if (effectiveIpv6Prefix && effectiveNetworkInterface && effectiveIpv6Count) {
      // 生成请求的IPv6数量
      const desiredTotal = Math.min(Math.max(1, Number(effectiveIpv6Count)), 100);
      
      // 生成IPv6地址
      ipv6Addresses = generateRandomIPv6(effectiveIpv6Prefix, desiredTotal);
      
      // 提取前缀长度
      let prefixLength = '/64'; // 默认前缀长度
      if (effectiveIpv6Prefix.includes('/')) {
        prefixLength = `/${effectiveIpv6Prefix.split('/')[1]}`;
      }
      
      // 生成IPv6配置命令
      ipv6Commands = ipv6Addresses.map(addr => 
        `sudo ip addr add ${addr}${prefixLength} dev ${effectiveNetworkInterface}`
      );
      
      // 构建最终地址列表：优先使用公网IPv4（如果有），然后使用IPv6地址
      if (publicIPv4) {
        finalAddresses = [publicIPv4, ...ipv6Addresses];
      } else {
        // 如果没有公网IPv4，则仅使用IPv6地址
        finalAddresses = [...ipv6Addresses];
      }
    } else {
      // 如果没有IPv6配置，则优先使用公网IPv4，然后是私网IPv4
      if (publicIPv4) {
        finalAddresses = [publicIPv4, ...privateIPv4s];
      } else {
        finalAddresses = [...privateIPv4s];
      }
    }
    
    // 确保至少有一个IP地址
    if (finalAddresses.length === 0) {
      return NextResponse.json(
        { message: '无法检测到可用的IP地址' },
        { status: 400 }
      );
    }
    
    // 生成配置内容
    let configContent = '';
    const finalUuid = uuid || randomUUID();
    const finalWsPath = wsPath || '/ws';
    
    // 添加日志配置
    configContent += `[log]\n`;
    configContent += `loglevel = "warning"\n\n`;
    
    for (let i = 0; i < finalAddresses.length; i++) {
      const currentIp = finalAddresses[i];
      const isIpv6 = currentIp.includes(':');
      const currentPort = port + i;
      
      configContent += `[[inbounds]]\n`;
      configContent += `port = ${currentPort}\n`;
      configContent += `protocol = "${type}"\n`;
      configContent += `tag = "tag_${i + 1}"\n`;
      
      // 添加监听地址 - 对所有地址(IPv4和IPv6)都明确指定监听地址
      configContent += `listen = "${currentIp}"\n`; // 明确绑定到当前IP地址
      
      configContent += `[inbounds.settings]\n`;
      
      if (type === 'socks') {
        configContent += `auth = "password"\n`;
        configContent += `udp = true\n`;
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
      // 确保所有出站流量都通过对应IP
      configContent += `sendThrough = "${currentIp}"\n`;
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
    
    // 应用配置前检查IPv6地址是否已经应用（查找是否存在于网络接口上）
    if (ipv6Addresses.length > 0) {
      try {
        const { stdout: ipv6Check } = await execPromise("ip -6 addr | grep -F 'inet6'");
        const existingIPv6Addresses = ipv6Check.trim().split('\n');
        
        // 检查是否有IPv6地址尚未应用
        const missingAddresses = ipv6Addresses.filter(addr => {
          // 从addr中提取基本IPv6地址（去除前缀长度）
          const baseAddr = addr.includes('/') ? addr.split('/')[0] : addr;
          return !existingIPv6Addresses.some(existingAddr => existingAddr.includes(baseAddr));
        });
        
        if (missingAddresses.length > 0) {
          console.log(`发现${missingAddresses.length}个IPv6地址尚未应用，自动应用中...`);
          
          // 优先使用网络API应用地址
          const apiUrl = new URL('/api/network/ipv6', 'http://localhost');
          const body = {
            commands: ipv6Commands
          };
          
          try {
            const apiResponse = await fetch(apiUrl, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(body)
            });
            
            if (!apiResponse.ok) {
              throw new Error('API调用失败');
            }
          } catch (apiError) {
            // API调用失败，尝试直接执行命令
            console.error('通过API应用IPv6地址失败，尝试直接执行命令', apiError);
            for (const cmd of ipv6Commands) {
              try {
                await execPromise(cmd);
              } catch (cmdError) {
                console.error(`执行命令失败: ${cmd}`, cmdError);
              }
            }
          }
        }
      } catch (error) {
        console.error('检查IPv6地址时出错:', error);
      }
    }
    
    // 重启服务
    try {
      await execPromise('systemctl restart xrayL.service');
      
      // 等待服务完全启动（最多等待5秒）
      let serviceReady = false;
      const startTime = Date.now();
      while (!serviceReady && (Date.now() - startTime) < 5000) {
        try {
          const { stdout } = await execPromise('systemctl is-active xrayL.service');
          if (stdout.trim() === 'active') {
            serviceReady = true;
          } else {
            // 等待200ms再检查
            await new Promise(resolve => setTimeout(resolve, 200));
          }
        } catch (e) {
          // 等待200ms再检查
          await new Promise(resolve => setTimeout(resolve, 200));
        }
      }
    } catch (error) {
      console.error('重启Xray服务失败:', error);
      throw new Error('重启Xray服务失败');
    }
    
    // 保存配置信息（持久化 IPv6 参数，便于默认复用）
    const configInfo: any = {
      type,
      startPort: port,
      endPort: port + finalAddresses.length - 1,
      ipAddresses: finalAddresses,
      ipv6Commands: ipv6Commands.length > 0 ? ipv6Commands : undefined,
      ...(type === 'socks' 
        ? { socksUsername, socksPassword } 
        : { uuid: finalUuid, wsPath: finalWsPath })
    };

    if (effectiveIpv6Prefix && effectiveNetworkInterface && effectiveIpv6Count) {
      configInfo.ipv6Prefix = effectiveIpv6Prefix;
      configInfo.ipv6Count = effectiveIpv6Count;
      configInfo.networkInterface = effectiveNetworkInterface;
    }
    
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