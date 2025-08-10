import { NextResponse } from 'next/server';
import { exec } from 'child_process';
import { promisify } from 'util';

const execPromise = promisify(exec);

// 获取IPv6地址列表
export async function GET() {
  try {
    const { stdout } = await execPromise("ip -6 addr show | grep 'inet6' | awk '{print $2}'");
    const ipv6Addresses = stdout.trim().split('\n').filter(Boolean);
    
    return NextResponse.json({ ipv6Addresses });
  } catch (error) {
    console.error('Error fetching IPv6 addresses:', error);
    return NextResponse.json(
      { message: '获取IPv6地址失败', error: String(error) },
      { status: 500 }
    );
  }
}

// 应用IPv6地址
export async function POST(request: Request) {
  try {
    const { commands } = await request.json();
    
    if (!commands) {
      return NextResponse.json(
        { message: '缺少命令参数' },
        { status: 400 }
      );
    }

    // 执行命令前进行简单验证，确保只包含IPv6相关命令
    if (!commands.includes('ip addr add') || commands.includes(';sudo') || commands.includes('&&')) {
      return NextResponse.json(
        { message: '无效的IPv6命令' },
        { status: 400 }
      );
    }

    // 分割并单独执行每个命令
    const commandList = commands.split(';').filter(Boolean);
    
    for (const cmd of commandList) {
      if (cmd.trim()) {
        await execPromise(cmd.trim());
      }
    }
    
    return NextResponse.json({ message: 'IPv6地址已应用' });
  } catch (error) {
    console.error('Error applying IPv6 addresses:', error);
    return NextResponse.json(
      { message: '应用IPv6地址失败', error: String(error) },
      { status: 500 }
    );
  }
} 