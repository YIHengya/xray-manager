import { NextResponse } from 'next/server';
import { readFile } from 'fs/promises';
import { existsSync } from 'fs';

export async function GET() {
  try {
    // 检查配置文件是否存在
    if (!existsSync('/etc/xrayL/config.json')) {
      return NextResponse.json({
        info: '尚未配置Xray代理'
      });
    }
    
    // 读取配置信息
    const configData = await readFile('/etc/xrayL/config.json', 'utf-8');
    const config = JSON.parse(configData);
    
    // 格式化配置信息
    let formattedInfo = '';
    if (config.type === 'socks') {
      formattedInfo = `
代理类型: SOCKS5
端口范围: ${config.startPort} - ${config.endPort}
账号: ${config.socksUsername}
密码: ${config.socksPassword}
IP地址: ${config.ipAddresses.join(', ')}
`;
      
      // 查找公网IPv4地址，用于所有的链接
      const isPrivateV4 = (ip: string): boolean => /^(10\.|192\.168\.|172\.(1[6-9]|2[0-9]|3[0-1])\.|127\.)/.test(ip);
      const ipv4Addresses = config.ipAddresses.filter((ip: string) => !ip.includes(':'));
      // 找出第一个公网IPv4，如果没有，则使用第一个IPv4，如果还是没有，则使用第一个IP（不管是什么类型）
      const mainIPv4 = ipv4Addresses.find((ip: string) => !isPrivateV4(ip)) || 
                      ipv4Addresses[0] || 
                      config.ipAddresses[0];
      
      // 添加SOCKS链接 - 使用公网IPv4和不同端口
      const auth = Buffer.from(`${config.socksUsername}:${config.socksPassword}`).toString('base64');
      
      formattedInfo += '\n---- SOCKS链接 ----\n';
      for (let i = 0; i < config.ipAddresses.length; i++) {
        const port = config.startPort + i;
        const currentIp = config.ipAddresses[i];
        // 为显示目的格式化绑定IP
        const formattedBindIp = currentIp.includes(':') ? `[${currentIp}]` : currentIp;
        // 所有链接都使用公网IPv4
        const socksLink = `socks://${auth}@${mainIPv4}:${port}#xray_socks`;
        formattedInfo += `${formattedBindIp}:${port}: ${socksLink}\n`;
      }
    } else if (config.type === 'vmess') {
      formattedInfo = `
代理类型: VMess+WS
端口范围: ${config.startPort} - ${config.endPort}
UUID: ${config.uuid}
WebSocket路径: ${config.wsPath}
IP地址: ${config.ipAddresses.join(', ')}
`;
      
      // 查找公网IPv4地址，用于所有的链接
      const isPrivateV4 = (ip: string): boolean => /^(10\.|192\.168\.|172\.(1[6-9]|2[0-9]|3[0-1])\.|127\.)/.test(ip);
      const ipv4Addresses = config.ipAddresses.filter((ip: string) => !ip.includes(':'));
      // 找出第一个公网IPv4，如果没有，则使用第一个IPv4，如果还是没有，则使用第一个IP（不管是什么类型）
      const mainIPv4 = ipv4Addresses.find((ip: string) => !isPrivateV4(ip)) || 
                      ipv4Addresses[0] || 
                      config.ipAddresses[0];
      
      formattedInfo += '\n---- VMess链接 ----\n';
      for (let i = 0; i < config.ipAddresses.length; i++) {
        const port = config.startPort + i;
        const currentIp = config.ipAddresses[i];
        // 为显示目的格式化绑定IP
        const formattedBindIp = currentIp.includes(':') ? `[${currentIp}]` : currentIp;
        
        // 构建VMess链接对象，使用公网IPv4
        const vmessObj = {
          v: '2',
          ps: `XrayManager-${port}`,
          add: mainIPv4,
          port: port,
          id: config.uuid,
          aid: '0',
          net: 'ws',
          type: 'none',
          host: '',
          path: config.wsPath,
          tls: ''
        };
        
        // 转为Base64格式的VMess链接
        const vmessLink = 'vmess://' + Buffer.from(JSON.stringify(vmessObj)).toString('base64');
        formattedInfo += `${formattedBindIp}:${port}: ${vmessLink}\n`;
      }
    }
    
    // 生成链接数组
    const links = [];
    
    // 查找公网IPv4地址，用于所有的链接
    const isPrivateV4 = (ip: string): boolean => /^(10\.|192\.168\.|172\.(1[6-9]|2[0-9]|3[0-1])\.|127\.)/.test(ip);
    const ipv4Addresses = config.ipAddresses.filter((ip: string) => !ip.includes(':'));
    // 找出第一个公网IPv4，如果没有，则使用第一个IPv4，如果还是没有，则使用第一个IP（不管是什么类型）
    const mainIPv4 = ipv4Addresses.find((ip: string) => !isPrivateV4(ip)) || 
                    ipv4Addresses[0] || 
                    config.ipAddresses[0];
    
    if (config.type === 'socks') {
      const auth = Buffer.from(`${config.socksUsername}:${config.socksPassword}`).toString('base64');
      for (let i = 0; i < config.ipAddresses.length; i++) {
        const port = config.startPort + i;
        const currentIp = config.ipAddresses[i];
        // 为显示目的格式化绑定IP
        const formattedBindIp = currentIp.includes(':') ? `[${currentIp}]` : currentIp;
        links.push({
          endpoint: `${formattedBindIp}:${port}`,
          link: `socks://${auth}@${mainIPv4}:${port}#xray_socks`
        });
      }
    } else if (config.type === 'vmess') {
      for (let i = 0; i < config.ipAddresses.length; i++) {
        const port = config.startPort + i;
        const currentIp = config.ipAddresses[i];
        // 为显示目的格式化绑定IP
        const formattedBindIp = currentIp.includes(':') ? `[${currentIp}]` : currentIp;
        const vmessObj = {
          v: '2',
          ps: `XrayManager-${port}`,
          add: mainIPv4,
          port: port,
          id: config.uuid,
          aid: '0',
          net: 'ws',
          type: 'none',
          host: '',
          path: config.wsPath,
          tls: ''
        };
        links.push({
          endpoint: `${formattedBindIp}:${port}`,
          link: 'vmess://' + Buffer.from(JSON.stringify(vmessObj)).toString('base64')
        });
      }
    }
    
    return NextResponse.json({
      info: formattedInfo.trim(),
      config,
      links
    });
  } catch (error) {
    console.error('获取Xray配置信息时出错:', error);
    return NextResponse.json(
      { message: '获取配置信息失败', error: String(error) },
      { status: 500 }
    );
  }
} 