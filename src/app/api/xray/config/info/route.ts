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
      
      // 添加SOCKS链接 - 使用第一个IP(外网IP)和多个端口
      const mainIP = config.ipAddresses[0];  // 使用第一个IP作为主IP
      const auth = Buffer.from(`${config.socksUsername}:${config.socksPassword}`).toString('base64');
      
      formattedInfo += '\n---- SOCKS链接 ----\n';
      for (let i = 0; i < config.ipAddresses.length; i++) {
        const port = config.startPort + i;
        const socksLink = `socks://${auth}@${mainIP}:${port}#xray_socks`;
        formattedInfo += `${mainIP}:${port}: ${socksLink}\n`;
      }
    } else if (config.type === 'vmess') {
      formattedInfo = `
代理类型: VMess+WS
端口范围: ${config.startPort} - ${config.endPort}
UUID: ${config.uuid}
WebSocket路径: ${config.wsPath}
IP地址: ${config.ipAddresses.join(', ')}
`;
      
      // 添加VMess链接 - 也使用第一个IP作为主IP
      const mainIP = config.ipAddresses[0];  // 使用第一个IP作为主IP
      
      formattedInfo += '\n---- VMess链接 ----\n';
      for (let i = 0; i < config.ipAddresses.length; i++) {
        const port = config.startPort + i;
        
        // 构建VMess链接对象
        const vmessObj = {
          v: '2',
          ps: `XrayManager-${mainIP}:${port}`,
          add: mainIP,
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
        formattedInfo += `${mainIP}:${port}: ${vmessLink}\n`;
      }
    }
    
    // 生成链接数组
    const links = [];
    const mainIP = config.ipAddresses[0];  // 使用第一个IP作为主IP
    
    if (config.type === 'socks') {
      const auth = Buffer.from(`${config.socksUsername}:${config.socksPassword}`).toString('base64');
      for (let i = 0; i < config.ipAddresses.length; i++) {
        const port = config.startPort + i;
        links.push({
          endpoint: `${mainIP}:${port}`,
          link: `socks://${auth}@${mainIP}:${port}#xray_socks`
        });
      }
    } else if (config.type === 'vmess') {
      for (let i = 0; i < config.ipAddresses.length; i++) {
        const port = config.startPort + i;
        const vmessObj = {
          v: '2',
          ps: `XrayManager-${mainIP}:${port}`,
          add: mainIP,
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
          endpoint: `${mainIP}:${port}`,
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