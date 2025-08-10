import { NextResponse } from 'next/server';
import { exec } from 'child_process';
import { promisify } from 'util';

const execPromise = promisify(exec);

export async function GET() {
  try {
    // 检查xrayL服务状态
    const { stdout, stderr } = await execPromise('systemctl is-active xrayL.service');
    const status = stdout.trim();
    
    // 获取更详细的状态信息
    const { stdout: statusOutput } = await execPromise('systemctl status xrayL.service --no-pager');
    
    return NextResponse.json({
      status: status === 'active' ? 'running' : 'stopped',
      isInstalled: true,
      details: statusOutput
    });
  } catch (error) {
    // 检查错误是否是因为服务不存在
    if (String(error).includes('could not be found')) {
      return NextResponse.json({
        status: 'not_installed',
        isInstalled: false,
        details: 'Xray服务未安装'
      });
    }
    
    // 其他错误
    console.error('获取Xray状态时出错:', error);
    return NextResponse.json({
      status: 'error',
      isInstalled: false,
      details: String(error)
    });
  }
} 