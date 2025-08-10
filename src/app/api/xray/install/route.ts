import { NextResponse } from 'next/server';
import { exec } from 'child_process';
import { promisify } from 'util';
import fs from 'fs/promises';
import path from 'path';

const execPromise = promisify(exec);

export async function POST() {
  try {
    // 检查Xray是否已安装
    try {
      await execPromise('command -v xrayL');
      return NextResponse.json({ 
        message: 'Xray已经安装' 
      });
    } catch (e) {
      // Xray未安装，继续安装过程
    }

    // 创建安装脚本
    const installScript = `
#!/bin/bash

echo "安装 Xray..."
apt-get install unzip -y || yum install unzip -y
wget https://github.com/XTLS/Xray-core/releases/download/v1.8.3/Xray-linux-64.zip
unzip Xray-linux-64.zip
mv xray /usr/local/bin/xrayL
chmod +x /usr/local/bin/xrayL

cat <<EOF >/etc/systemd/system/xrayL.service
[Unit]
Description=XrayL Service
After=network.target

[Service]
ExecStart=/usr/local/bin/xrayL -c /etc/xrayL/config.toml
Restart=on-failure
User=nobody
RestartSec=3

[Install]
WantedBy=multi-user.target
EOF

systemctl daemon-reload
systemctl enable xrayL.service
mkdir -p /etc/xrayL
echo "Xray 安装完成."
`;

    // 保存安装脚本
    const scriptPath = '/tmp/install_xray.sh';
    await fs.writeFile(scriptPath, installScript, { mode: 0o755 });

    // 执行安装脚本
    const { stdout, stderr } = await execPromise(`sudo bash ${scriptPath}`);
    
    // 清理临时脚本
    await fs.unlink(scriptPath);

    return NextResponse.json({ 
      message: 'Xray安装成功', 
      details: stdout 
    });
  } catch (error) {
    console.error('安装Xray时出错:', error);
    return NextResponse.json(
      { message: '安装Xray失败', error: String(error) },
      { status: 500 }
    );
  }
} 