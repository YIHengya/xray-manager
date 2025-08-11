import { NextResponse } from 'next/server';
import { exec } from 'child_process';
import { promisify } from 'util';

const execPromise = promisify(exec);

// 获取IPv6地址列表和网络接口列表
export async function GET() {
  try {
    // 获取IPv6地址
    const { stdout: ipv6Stdout } = await execPromise("ip -6 addr show | grep 'inet6' | awk '{print $2}'");
    const ipv6Addresses = ipv6Stdout.trim().split('\n').filter(Boolean);
    
    // 获取网络接口列表
    const { stdout: ifaceStdout } = await execPromise("ip link show | grep -v 'lo:' | grep 'state' | awk -F': ' '{print $2}' | cut -d '@' -f1");
    const networkInterfaces = ifaceStdout.trim().split('\n').filter(Boolean);
    
    return NextResponse.json({ 
      ipv6Addresses,
      networkInterfaces
    });
  } catch (error) {
    console.error('Error fetching network information:', error);
    return NextResponse.json(
      { message: '获取网络信息失败', error: String(error) },
      { status: 500 }
    );
  }
}

// 验证IPv6命令是否安全
function isValidIpv6Command(cmd: string): boolean {
  // 只允许ip addr add命令，且必须包含dev参数
  if (!cmd.includes('ip addr add') || !cmd.includes(' dev ')) {
    return false;
  }
  
  // 不允许包含管道、重定向、命令连接符等
  if (cmd.includes('|') || cmd.includes('>') || cmd.includes('<') || 
      cmd.includes('&&') || cmd.includes('||') || cmd.includes(';')) {
    return false;
  }
  
  // 确保命令格式为 ip addr add <ipv6地址> dev <网卡名>
  const parts = cmd.trim().split(' ');
  if (parts.length < 6 || parts[0] !== 'sudo' || parts[1] !== 'ip' || 
      parts[2] !== 'addr' || parts[3] !== 'add' || parts[5] !== 'dev') {
    return false;
  }
  
  // 检查IPv6地址格式
  const ipv6Part = parts[4];
  if (!ipv6Part.includes(':') || !ipv6Part.includes('/')) {
    return false;
  }
  
  return true;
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

    // 处理命令数组
    if (Array.isArray(commands)) {
      // 验证所有命令
      for (const cmd of commands) {
        if (typeof cmd !== 'string' || !isValidIpv6Command(cmd)) {
          return NextResponse.json(
            { message: `无效的IPv6命令: ${cmd}` },
            { status: 400 }
          );
        }
      }
      
      // 执行命令
      const results = [];
      for (const cmd of commands) {
        try {
          const { stdout, stderr } = await execPromise(cmd);
          results.push({ command: cmd, success: true, output: stdout });
        } catch (err) {
          results.push({ command: cmd, success: false, error: String(err) });
        }
      }
      
      // 检查执行结果
      const failedCommands = results.filter(r => !r.success);
      if (failedCommands.length > 0) {
        return NextResponse.json({ 
          message: '部分IPv6地址应用失败',
          results,
          failedCount: failedCommands.length
        }, { status: 207 });
      }
      
      return NextResponse.json({ 
        message: 'IPv6地址已应用', 
        results,
        successCount: results.length
      });
    } 
    // 处理字符串命令
    else if (typeof commands === 'string') {
      let commandList = [];
      
      // 分割命令
      if (commands.includes('\n')) {
        commandList = commands.split('\n').filter(Boolean);
      } else if (commands.includes(';')) {
        commandList = commands.split(';').filter(Boolean);
      } else {
        commandList = [commands];
      }
      
      // 验证所有命令
      for (const cmd of commandList) {
        if (!isValidIpv6Command(cmd.trim())) {
          return NextResponse.json(
            { message: `无效的IPv6命令: ${cmd.trim()}` },
            { status: 400 }
          );
        }
      }
      
      // 执行命令
      const results = [];
      for (const cmd of commandList) {
        if (cmd.trim()) {
          try {
            const { stdout, stderr } = await execPromise(cmd.trim());
            results.push({ command: cmd.trim(), success: true, output: stdout });
          } catch (err) {
            results.push({ command: cmd.trim(), success: false, error: String(err) });
          }
        }
      }
      
      // 检查执行结果
      const failedCommands = results.filter(r => !r.success);
      if (failedCommands.length > 0) {
        return NextResponse.json({ 
          message: '部分IPv6地址应用失败',
          results,
          failedCount: failedCommands.length
        }, { status: 207 });
      }
      
      return NextResponse.json({ 
        message: 'IPv6地址已应用', 
        results,
        successCount: results.length
      });
    } else {
      return NextResponse.json(
        { message: '命令格式无效' },
        { status: 400 }
      );
    }
  } catch (error) {
    console.error('Error applying IPv6 addresses:', error);
    return NextResponse.json(
      { message: '应用IPv6地址失败', error: String(error) },
      { status: 500 }
    );
  }
} 