import { NextResponse } from 'next/server';
import { readFile } from 'fs/promises';
import { existsSync } from 'fs';
import { exec } from 'child_process';
import { promisify } from 'util';
import http from 'http';
import net from 'net';
import { Readable } from 'stream';
import { setTimeout } from 'timers/promises';

const execPromise = promisify(exec);

// 测试代理连通性的函数
async function checkProxy(type: string, host: string, port: number, username?: string, password?: string, uuid?: string, wsPath?: string, testUrl?: string): Promise<{ delay: number, status: string }> {
  try {
    if (type === 'socks') {
      return await checkSocksProxy(host, port, username, password, testUrl);
    } else if (type === 'vmess') {
      return await checkVmessProxy(host, port, uuid, wsPath, testUrl);
    } else {
      throw new Error('不支持的代理类型');
    }
  } catch (error) {
    console.error(`检测代理 ${host}:${port} 失败:`, error);
    return {
      delay: -1,
      status: 'failed'
    };
  }
}

// 检测Socks5代理
async function checkSocksProxy(host: string, port: number, username?: string, password?: string, testUrl: string = 'https://www.google.com'): Promise<{ delay: number, status: string }> {
  const startTime = Date.now();
  
  try {
    // 处理IPv6地址格式
    const cleanHost = host.replace(/[\[\]]/g, '');
    
    // 对IPv6地址使用方括号
    const formattedHost = cleanHost.includes(':') ? `[${cleanHost}]` : cleanHost;
    
    // 使用curl通过SOCKS5代理访问测试网站
    const testCmd = `curl -s -o /dev/null -w "%{time_total}" --connect-timeout 5 -x socks5://${username}:${password}@${formattedHost}:${port} ${testUrl}`;
    
    console.log(`执行测试命令: ${testCmd}`);
    
    const { stdout, stderr } = await execPromise(testCmd);
    
    // 计算延迟
    const delay = parseFloat(stdout) * 1000;
    return {
      delay: Math.round(delay),
      status: 'success'
    };
  } catch (error) {
    console.log(`SOCKS测试失败 ${host}:${port}: ${error}`);
    return {
      delay: -1,
      status: 'timeout'
    };
  }
}

// 检测VMess代理
async function checkVmessProxy(host: string, port: number, uuid?: string, wsPath?: string, testUrl: string = 'https://www.google.com'): Promise<{ delay: number, status: string }> {
  try {
    // 对于VMess，我们可以使用v2ray测试，但这里简化为检查连接端口是否开放
    // 实际应用中可以使用v2ray/xray命令行工具进行测试
    const startTime = Date.now();
    
    // 处理IPv6地址格式
    const cleanHost = host.replace(/[\[\]]/g, '');
    
    return new Promise((resolve) => {
      const socket = net.connect({
        host: cleanHost,
        port: port,
        timeout: 5000
      });
      
      socket.on('connect', () => {
        socket.end();
        resolve({
          delay: Date.now() - startTime,
          status: 'success'
        });
      });
      
      socket.on('error', (err) => {
        console.log(`连接错误 ${cleanHost}:${port}: ${err.message}`);
        resolve({
          delay: -1,
          status: 'failed'
        });
      });
      
      socket.on('timeout', () => {
        socket.destroy();
        console.log(`连接超时 ${cleanHost}:${port}`);
        resolve({
          delay: -1,
          status: 'timeout'
        });
      });
    });
  } catch (error) {
    console.error(`检测代理异常: ${error}`);
    return {
      delay: -1,
      status: 'error'
    };
  }
}

export async function GET(request: Request) {
  try {
    // 获取请求URL和测试URL参数
    const url = new URL(request.url);
    const testUrl = url.searchParams.get('testUrl') || 'https://www.google.com';
    
    // 可选：添加IPv6专用测试网站
    const testIPv6 = url.searchParams.get('testIPv6') === 'true';
    const ipv6TestUrl = 'https://ipv6.google.com';
    const actualTestUrl = testIPv6 ? ipv6TestUrl : testUrl;
    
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
    
    // 准备检测结果
    const results: { [key: string]: { delay: number, status: string } } = {};
    const { type, startPort, ipAddresses, socksUsername, socksPassword, uuid, wsPath } = config;
    
    // 检测每个端口
    const checkPromises = ipAddresses.map(async (ip: string, index: number) => {
      const port = startPort + index;
      const endpoint = `${ip}:${port}`;
      
      // 添加一个小延迟以避免同时发起太多请求
      await setTimeout(index * 200);
      
      if (type === 'socks') {
        results[endpoint] = await checkProxy(type, ip, port, socksUsername, socksPassword, undefined, undefined, actualTestUrl);
      } else if (type === 'vmess') {
        results[endpoint] = await checkProxy(type, ip, port, undefined, undefined, uuid, wsPath, actualTestUrl);
      }
    });
    
    await Promise.all(checkPromises);
    
    return NextResponse.json({
      testUrl: actualTestUrl,
      results
    });
  } catch (error) {
    console.error('检测代理可用性时出错:', error);
    return NextResponse.json(
      { message: '检测代理可用性失败', error: String(error) },
      { status: 500 }
    );
  }
} 