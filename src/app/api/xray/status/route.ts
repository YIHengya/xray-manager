import { NextResponse } from 'next/server';
import { exec } from 'child_process';
import { promisify } from 'util';

const execPromise = promisify(exec);

export async function GET() {
  try {
    // 检查xrayL服务状态
    let status, details;
    try {
      const { stdout } = await execPromise('systemctl is-active xrayL.service');
      status = stdout.trim();
    } catch (error) {
      // 如果命令失败，可能是服务不存在或处于中间状态
      // 获取原始输出，即使命令返回非零退出码
      const output = String(error).match(/stdout: '(.+?)\\n'/)?.[1] || '';
      status = output.trim() || 'unknown';
    }

    // 获取更详细的状态信息，无论服务状态如何
    try {
      const { stdout: statusOutput } = await execPromise('systemctl status xrayL.service --no-pager');
      details = statusOutput;
    } catch (error) {
      // 如果服务不存在，这里会抓取到详细错误
      details = String(error);
      
      // 检查错误是否是因为服务不存在
      if (details.includes('could not be found')) {
        return NextResponse.json({
          status: 'not_installed',
          isInstalled: false,
          details: 'Xray服务未安装'
        });
      }
    }
    
    // 如果服务处于失败状态，获取最近的日志
    if (status === 'failed' || status === 'activating') {
      try {
        const { stdout: journalOutput } = await execPromise('journalctl -u xrayL.service -n 20 --no-pager');
        details += '\n\n---- 最近日志 ----\n' + journalOutput;
      } catch (e) {
        console.error('获取日志失败:', e);
      }
    }
    
    // 根据获取的状态返回适当的结果
    return NextResponse.json({
      status: status === 'active' ? 'running' : 
             status === 'activating' ? 'starting' :
             status === 'deactivating' ? 'stopping' :
             status === 'inactive' ? 'stopped' : status,
      isInstalled: true,
      details: details
    });
  } catch (error) {
    // 处理其他未预期的错误
    console.error('获取Xray状态时出错:', error);
    return NextResponse.json({
      status: 'error',
      isInstalled: false,
      details: String(error)
    });
  }
}

// 启动或停止Xray服务
export async function POST(request: Request) {
  try {
    const { action } = await request.json();
    
    if (!action || (action !== 'start' && action !== 'stop' && action !== 'restart')) {
      return NextResponse.json(
        { message: '操作无效，请指定 start/stop/restart' },
        { status: 400 }
      );
    }
    
    let command = '';
    switch (action) {
      case 'start':
        command = 'sudo systemctl start xrayL.service';
        break;
      case 'stop':
        command = 'sudo systemctl stop xrayL.service';
        break;
      case 'restart':
        command = 'sudo systemctl restart xrayL.service';
        break;
    }
    
    try {
      await execPromise(command);
    } catch (error) {
      console.error(`执行命令失败: ${command}`, error);
      return NextResponse.json(
        { message: '操作Xray服务失败', error: String(error) },
        { status: 500 }
      );
    }
    
    // 等待一小段时间以确保服务状态更新
    await new Promise(resolve => setTimeout(resolve, 1500));
    
    // 获取更新后的状态
    let status;
    try {
      const { stdout } = await execPromise('systemctl is-active xrayL.service');
      status = stdout.trim();
    } catch (error) {
      // 获取原始输出，即使命令返回非零退出码
      const output = String(error).match(/stdout: '(.+?)\\n'/)?.[1] || '';
      status = output.trim() || 'unknown';
    }
    
    return NextResponse.json({
      message: `已${action === 'start' ? '启动' : action === 'stop' ? '停止' : '重启'}Xray服务`,
      status: status === 'active' ? 'running' : 
             status === 'activating' ? 'starting' :
             status === 'deactivating' ? 'stopping' :
             status === 'inactive' ? 'stopped' : status
    });
  } catch (error) {
    console.error(`${error instanceof Error ? error.message : String(error)}`);
    return NextResponse.json(
      { message: '操作Xray服务失败', error: String(error) },
      { status: 500 }
    );
  }
} 