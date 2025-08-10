import { NextResponse } from 'next/server';
import { exec } from 'child_process';
import { promisify } from 'util';
import fs from 'fs/promises';
import { randomUUID } from 'crypto';

const execPromise = promisify(exec);

export async function POST(request: Request) {
  try {
    const { type, startPort, socksUsername, socksPassword, uuid, wsPath } = await request.json();
    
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
    
    // 获取IP地址
    const { stdout: ipOutput } = await execPromise('hostname -I');
    const ipAddresses = ipOutput.trim().split(' ').filter(Boolean);
    
    // 生成配置内容
    let configContent = '';
    const finalUuid = uuid || randomUUID();
    const finalWsPath = wsPath || '/ws';
    
    for (let i = 0; i < ipAddresses.length; i++) {
      configContent += `[[inbounds]]\n`;
      configContent += `port = ${port + i}\n`;
      configContent += `protocol = "${type}"\n`;
      configContent += `tag = "tag_${i + 1}"\n`;
      configContent += `[inbounds.settings]\n`;
      
      if (type === 'socks') {
        configContent += `auth = "password"\n`;
        configContent += `udp = true\n`;
        configContent += `ip = "${ipAddresses[i]}"\n`;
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
      configContent += `sendThrough = "${ipAddresses[i]}"\n`;
      configContent += `protocol = "freedom"\n`;
      configContent += `tag = "tag_${i + 1}"\n\n`;
      configContent += `[[routing.rules]]\n`;
      configContent += `type = "field"\n`;
      configContent += `inboundTag = "tag_${i + 1}"\n`;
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
    
    // 重启服务
    await execPromise('systemctl restart xrayL.service');
    
    // 保存配置信息
    const configInfo = {
      type,
      startPort: port,
      endPort: port + ipAddresses.length - 1,
      ipAddresses,
      ...(type === 'socks' 
        ? { socksUsername, socksPassword } 
        : { uuid: finalUuid, wsPath: finalWsPath })
    };
    
    await fs.writeFile('/etc/xrayL/config.json', JSON.stringify(configInfo, null, 2));
    
    return NextResponse.json({
      message: '配置成功应用',
      config: configInfo
    });
  } catch (error) {
    console.error('配置Xray时出错:', error);
    return NextResponse.json(
      { message: '配置Xray失败', error: String(error) },
      { status: 500 }
    );
  }
} 