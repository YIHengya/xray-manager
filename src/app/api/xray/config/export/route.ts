import { NextResponse } from 'next/server';
import { readFile } from 'fs/promises';
import { existsSync } from 'fs';
import { parse } from 'url';
import fs from 'fs';
import toml from 'toml';

export async function GET(request: Request) {
  try {
    // 检查配置文件是否存在
    if (!existsSync('/etc/xrayL/config.json')) {
      return NextResponse.json(
        { message: '尚未配置Xray代理' },
        { status: 404 }
      );
    }
    
    // 读取配置信息
    const configJson = await readFile('/etc/xrayL/config.json', 'utf-8');
    const config = JSON.parse(configJson);
    
    // 读取TOML配置文件
    let configToml = '';
    if (existsSync('/etc/xrayL/config.toml')) {
      configToml = await readFile('/etc/xrayL/config.toml', 'utf-8');
    }
    
    // 解析URL获取查询参数
    const { searchParams } = new URL(request.url);
    const format = searchParams.get('format') || 'json';
    
    // 根据请求格式准备响应
    let fileContent = '';
    let fileName = 'xray-config';
    let contentType = '';
    
    if (format === 'json') {
      fileContent = JSON.stringify(config, null, 2);
      fileName += '.json';
      contentType = 'application/json';
    } else if (format === 'txt') {
      // 文本格式配置
      const lines = [];
      lines.push(`代理类型: ${config.type}`);
      lines.push(`端口范围: ${config.startPort} - ${config.endPort}`);
      
      if (config.type === 'socks') {
        lines.push(`账号: ${config.socksUsername}`);
        lines.push(`密码: ${config.socksPassword}`);
      } else if (config.type === 'vmess') {
        lines.push(`UUID: ${config.uuid}`);
        lines.push(`WebSocket路径: ${config.wsPath}`);
        lines.push(`\n---- VMess链接 ----`);
        
        for (let i = 0; i < config.ipAddresses.length; i++) {
          const ip = config.ipAddresses[i];
          const port = config.startPort + i;
          
          // 构建VMess链接对象
          const vmessObj = {
            v: '2',
            ps: `XrayManager-${ip}:${port}`,
            add: ip,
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
          lines.push(`${ip}:${port}: ${vmessLink}`);
        }
      }
      
      lines.push(`\nIP地址列表:`);
      config.ipAddresses.forEach((ip: string) => {
        lines.push(ip);
      });
      
      fileContent = lines.join('\n');
      fileName += '.txt';
      contentType = 'text/plain';
    } else if (format === 'toml') {
      // 直接返回TOML配置文件
      fileContent = configToml;
      fileName += '.toml';
      contentType = 'application/toml';
    } else {
      return NextResponse.json(
        { message: '不支持的导出格式' },
        { status: 400 }
      );
    }
    
    // 构造响应
    return new NextResponse(fileContent, {
      status: 200,
      headers: {
        'Content-Type': contentType,
        'Content-Disposition': `attachment; filename="${fileName}"`,
      },
    });
  } catch (error) {
    console.error('导出配置时出错:', error);
    return NextResponse.json(
      { message: '导出配置失败', error: String(error) },
      { status: 500 }
    );
  }
} 