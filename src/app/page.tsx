"use client";

import Image from "next/image";
import { useState, FormEvent, useEffect } from "react";

export default function Home() {
  const [proxyType, setProxyType] = useState("socks");
  const [startPort, setStartPort] = useState(20000);
  const [portCount, setPortCount] = useState(5); // 新增：端口数量设置
  const [socksUsername, setSocksUsername] = useState("userb");
  const [socksPassword, setSocksPassword] = useState("passwordb");
  const [uuid, setUuid] = useState("");
  const [wsPath, setWsPath] = useState("/ws");
  const [ipv6Prefix, setIpv6Prefix] = useState("");
  const [ipv6Count, setIpv6Count] = useState(5);
  const [networkInterface, setNetworkInterface] = useState("");
  const [availableInterfaces, setAvailableInterfaces] = useState<string[]>([]);
  const [ipv6Prefixes, setIpv6Prefixes] = useState<string[]>([]);
  const [ipv6Commands, setIpv6Commands] = useState("");
  const [xrayStatus, setXrayStatus] = useState("未知");
  const [serviceDetails, setServiceDetails] = useState("");
  const [showServiceDetails, setShowServiceDetails] = useState(false);
  const [configInfo, setConfigInfo] = useState("暂无配置信息");
  const [ipv6List, setIpv6List] = useState("暂无IPv6地址");
  const [isLoading, setIsLoading] = useState(false);
  const [proxyLinks, setProxyLinks] = useState<{endpoint: string, link: string}[]>([]);
  const [copiedLink, setCopiedLink] = useState("");
  const [checkingEndpoint, setCheckingEndpoint] = useState("");
  const [checkResults, setCheckResults] = useState<{[key: string]: {status: string, delay: number} | null}>({});
  const [statusRefreshInterval, setStatusRefreshInterval] = useState(5000); // 默认5秒刷新一次
  const [useHeTunnel, setUseHeTunnel] = useState(false);
  const [heRemote, setHeRemote] = useState("216.66.86.114");
  const [heLocalIPv4, setHeLocalIPv4] = useState("");
  const [heClientIPv6, setHeClientIPv6] = useState("");
  const [heServerIPv6, setHeServerIPv6] = useState("");
  const [heStatus, setHeStatus] = useState<{enabled: boolean, ifaceUp: boolean, defaultV6?: string, currentLocalIPv4?: string, currentRemoteIPv4?: string, hasDefaultViaHe?: boolean} | null>(null);
  const [heYaml, setHeYaml] = useState("");
  const [heMismatch, setHeMismatch] = useState<{local?: string, remote?: string} | null>(null);
  const [heAppliedVia, setHeAppliedVia] = useState<string>("");

  useEffect(() => {
    // 加载初始状态
    fetchXrayStatus();
    fetchConfigInfo();
    fetchIpv6List();
    fetchSystemInfo(); // 新增：获取系统网络信息
    fetchHeTunnelStatus();

    // 设置定时器定期刷新状态
    const statusTimer = setInterval(fetchXrayStatus, statusRefreshInterval);
    return () => clearInterval(statusTimer);
  }, [statusRefreshInterval]); // 当刷新间隔变化时重新设置定时器

  // 根据服务状态调整刷新频率
  useEffect(() => {
    if (xrayStatus === "启动中" || xrayStatus === "停止中") {
      // 对于过渡状态，更频繁地刷新（1秒一次）
      setStatusRefreshInterval(1000);
    } else {
      // 对于稳定状态，减少刷新频率（5秒一次）
      setStatusRefreshInterval(5000);
    }
  }, [xrayStatus]);

  // 当系统没有原生 IPv6 前缀时，提示可用 HE 隧道
  useEffect(() => {
    if (ipv6Prefixes.length === 0 && (!heStatus || !heStatus.ifaceUp)) {
      // 自动打开隧道面板，但不打断用户
      setUseHeTunnel(true);
    }
  }, [ipv6Prefixes, heStatus]);

  const fetchXrayStatus = async () => {
    try {
      const response = await fetch("/api/xray/status");
      if (response.ok) {
        const data = await response.json();
        // 处理更多状态
        if (data.status === "running") {
          setXrayStatus("运行中");
        } else if (data.status === "stopped" || data.status === "inactive") {
          setXrayStatus("已停止");
        } else if (data.status === "starting" || data.status === "activating") {
          setXrayStatus("启动中");
        } else if (data.status === "stopping" || data.status === "deactivating") {
          setXrayStatus("停止中");
        } else if (data.status === "failed") {
          setXrayStatus("启动失败");
        } else {
          setXrayStatus("未知");
        }
        
        // 保存服务详情
        if (data.details) {
          setServiceDetails(data.details);
        }
      }
    } catch (error) {
      console.error("获取Xray状态失败", error);
    }
  };

  // 控制Xray服务
  const handleXrayControl = async (action: 'start' | 'stop' | 'restart') => {
    setIsLoading(true);
    try {
      const response = await fetch("/api/xray/status", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action })
      });
      
      if (response.ok) {
        const data = await response.json();
        setXrayStatus(data.status === "running" ? "运行中" : "已停止");
        alert(data.message);
      } else {
        const error = await response.json();
        alert(`操作失败: ${error.message}`);
      }
    } catch (error) {
      console.error("控制Xray服务失败", error);
      alert("操作服务时发生错误");
    } finally {
      setIsLoading(false);
    }
  };
  
  // 重置并重新应用配置
  const handleResetAndReapplyConfig = async () => {
    if (!confirm("这将删除现有配置并重新生成，确定要继续吗？")) {
      return;
    }
    
    setIsLoading(true);
    try {
      // 先停止服务
      await fetch("/api/xray/status", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "stop" })
      });
      
      // 应用当前配置
      const configData = {
        type: proxyType,
        startPort,
        ...(proxyType === "socks" 
          ? { socksUsername, socksPassword } 
          : { uuid: uuid || undefined, wsPath }),
        // 添加IPv6参数
        ipv6Prefix: ipv6Prefix || undefined,
        ipv6Count: portCount || undefined, // 使用portCount替代ipv6Count
        networkInterface: networkInterface || undefined
      };
      
      const response = await fetch("/api/xray/config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(configData)
      });
      
      if (response.ok) {
        const data = await response.json();
        
        // 检查是否需要应用IPv6地址
        if (data.needApplyIPv6 && Array.isArray(data.ipv6Commands) && data.ipv6Commands.length > 0) {
          // 存储生成的IPv6命令
          setIpv6Commands(data.ipv6Commands.join('\n'));
          
          // 自动应用IPv6地址
          try {
            const ipv6Response = await fetch("/api/network/ipv6", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ commands: data.ipv6Commands })
            });
            
            if (ipv6Response.ok) {
              const ipv6Data = await ipv6Response.json();
              if (ipv6Data.failedCount) {
                console.log(`有${ipv6Data.failedCount}个IPv6地址应用失败`);
              }
              
              // 应用后验证IPv6地址是否成功设置
              await fetchIpv6List();
              // 重启服务以确保Xray使用新的IPv6地址
              await fetch("/api/xray/status", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ action: "restart" })
              });
            }
          } catch (ipv6Error) {
            console.error("应用IPv6地址失败", ipv6Error);
            alert(`应用IPv6地址失败: ${ipv6Error instanceof Error ? ipv6Error.message : '未知错误'}`);
          }
        }
        
        alert("配置已重置并重新应用");
        fetchXrayStatus();
        fetchConfigInfo();
        fetchIpv6List();
        
        // 如果配置包含IPv6，提醒用户可能需要检查
        if (ipv6Prefix) {
          setTimeout(() => {
            alert("提示：如果您使用了IPv6配置，请检查IPv6地址列表确认地址是否正确应用");
          }, 1000);
        }
      } else {
        const error = await response.json();
        throw new Error(`应用配置失败: ${error.message}`);
      }
    } catch (error) {
      console.error("重置配置失败", error);
      alert(`重置配置失败: ${error instanceof Error ? error.message : '未知错误'}`);
    } finally {
      setIsLoading(false);
    }
  };
  
  const fetchConfigInfo = async () => {
    try {
      const response = await fetch("/api/xray/config/info");
      if (response.ok) {
        const data = await response.json();
        setConfigInfo(data.info || "暂无配置信息");
        
        // 更新代理链接
        if (data.links && Array.isArray(data.links)) {
          setProxyLinks(data.links);
        }
      }
    } catch (error) {
      console.error("获取配置信息失败", error);
    }
  };

  const fetchIpv6List = async () => {
    try {
      const response = await fetch("/api/network/ipv6");
      if (response.ok) {
        const data = await response.json();
        setIpv6List(data.ipv6Addresses.join("\n") || "暂无IPv6地址");
      }
    } catch (error) {
      console.error("获取IPv6地址列表失败", error);
    }
  };

  // 新增: 获取系统网络信息
  const fetchSystemInfo = async () => {
    try {
      const response = await fetch("/api/network/info");
      if (response.ok) {
        const data = await response.json();
        
        // 设置可用网络接口列表
        if (data.networkInterfaces && Array.isArray(data.networkInterfaces)) {
          setAvailableInterfaces(data.networkInterfaces);
        }
        
        // 设置默认网络接口
        if (data.defaultInterface && !networkInterface) {
          setNetworkInterface(data.defaultInterface);
        }
        
        // 设置IPv6前缀列表
        if (data.ipv6Prefixes && Array.isArray(data.ipv6Prefixes)) {
          setIpv6Prefixes(data.ipv6Prefixes);
          
          // 如果有可用的IPv6前缀并且当前未设置前缀，则使用第一个
          if (data.ipv6Prefixes.length > 0 && !ipv6Prefix) {
            setIpv6Prefix(data.ipv6Prefixes[0]);
          }
        }
        
        // 自动填充本机公网 IPv4 到 HE local 字段
        if (data.publicIPv4 && !heLocalIPv4) {
          setHeLocalIPv4(data.publicIPv4);
        }
      }
    } catch (error) {
      console.error("获取系统网络信息失败", error);
    }
  };

  const handleProxyTypeChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setProxyType(e.target.value);
  };

  const handleApplyConfig = async () => {
    setIsLoading(true);
    try {
      const configData = {
        type: proxyType,
        startPort,
        ...(proxyType === "socks" 
          ? { socksUsername, socksPassword } 
          : { uuid: uuid || undefined, wsPath }),
        // 添加IPv6参数
        ipv6Prefix: ipv6Prefix || undefined,
        ipv6Count: portCount || undefined, // 使用portCount替代ipv6Count
        networkInterface: networkInterface || undefined
      };
      
      const response = await fetch("/api/xray/config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(configData)
      });
      
      if (response.ok) {
        const data = await response.json();
        
        // 检查是否需要应用IPv6地址
        if (data.needApplyIPv6 && Array.isArray(data.ipv6Commands) && data.ipv6Commands.length > 0) {
          // 存储生成的IPv6命令
          setIpv6Commands(data.ipv6Commands.join('\n'));
          
          // 自动应用IPv6地址
          const ipv6Response = await fetch("/api/network/ipv6", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ commands: data.ipv6Commands })
          });
          
          if (ipv6Response.ok) {
            const ipv6Data = await ipv6Response.json();
            if (ipv6Data.failedCount) {
              alert(`配置应用成功，但有${ipv6Data.failedCount}个IPv6地址应用失败`);
            } else {
              alert("配置和IPv6地址应用成功");
            }
            
            // 验证IPv6地址是否成功设置并获取列表
            await fetchIpv6List();
            
            // 确保Xray使用新的IPv6地址，重启服务
            await fetch("/api/xray/status", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ action: "restart" })
            });
          } else {
            const error = await ipv6Response.json();
            alert(`配置应用成功，但IPv6地址应用失败: ${error.message}`);
          }
        } else {
          alert("配置应用成功");
        }
        
        fetchXrayStatus();
        fetchConfigInfo();
        fetchIpv6List(); // 更新IPv6列表
      } else {
        const error = await response.json();
        alert(`配置应用失败: ${error.message}`);
      }
    } catch (error) {
      console.error("应用配置时出错", error);
      alert("应用配置时发生错误");
    } finally {
      setIsLoading(false);
    }
  };

  const handleGenerateIpv6 = async () => {
    setIsLoading(true);
    try {
      if (!ipv6Prefix) {
        alert("请输入IPv6前缀");
        return;
      }
      
      if (!networkInterface) {
        alert("请输入网卡名称");
        return;
      }
      
      const response = await fetch("/api/network/ipv6-prefix", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prefix: ipv6Prefix,
          count: portCount, // 使用portCount替代ipv6Count
          interface: networkInterface
        })
      });
      
      if (response.ok) {
        const data = await response.json();
        
        // 确保commands是数组
        const generatedCommands = Array.isArray(data.commands) ? data.commands : [data.commands];
        
        setIpv6Commands(generatedCommands.join('\n'));
        alert(`已生成${generatedCommands.length}个IPv6地址，您可以点击"应用IPv6"来配置网络接口`);
        
        // 显示生成的地址
        if (Array.isArray(data.addresses) && data.addresses.length > 0) {
          console.log("生成的IPv6地址:", data.addresses);
        }
      } else {
        const error = await response.json();
        alert(`生成IPv6地址失败: ${error.message}`);
      }
    } catch (error) {
      console.error("生成IPv6地址时出错", error);
      alert("生成IPv6地址时发生错误");
    } finally {
      setIsLoading(false);
    }
  };

  // 新增: 一键生成并应用IPv6地址的函数
  const handleOneClickIPv6 = async () => {
    setIsLoading(true);
    try {
      if (!ipv6Prefix) {
        alert("请输入IPv6前缀");
        return;
      }
      
      // 先生成IPv6
      const genResponse = await fetch("/api/network/ipv6-prefix", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prefix: ipv6Prefix,
          count: portCount, // 使用portCount替代ipv6Count
          interface: networkInterface
        })
      });
      
      if (!genResponse.ok) {
        const error = await genResponse.json();
        throw new Error(`生成IPv6地址失败: ${error.message}`);
      }
      
      const genData = await genResponse.json();
      
      // 确保commands是数组
      const oneClickCommands = Array.isArray(genData.commands) ? genData.commands : [genData.commands].filter(Boolean);
      
      // 更新UI状态
      setIpv6Commands(oneClickCommands.join('\n'));
      
      // 立即应用生成的IPv6
      const applyResponse = await fetch("/api/network/ipv6", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          commands: oneClickCommands
        })
      });
      
      if (applyResponse.ok) {
        const responseData = await applyResponse.json();
        if (responseData.failedCount) {
          alert(`IPv6地址部分应用成功: ${oneClickCommands.length - responseData.failedCount}/${oneClickCommands.length}`);
        } else {
          alert(`IPv6地址已成功生成并应用: ${oneClickCommands.length}个地址`);
        }
        fetchIpv6List();
      } else {
        const error = await applyResponse.json();
        throw new Error(`应用IPv6地址失败: ${error.message}`);
      }
    } catch (error) {
      console.error("一键生成并应用IPv6时出错", error);
      alert(`操作失败: ${error instanceof Error ? error.message : '未知错误'}`);
    } finally {
      setIsLoading(false);
    }
  };

  const handleApplyIpv6 = async () => {
    setIsLoading(true);
    try {
      if (!ipv6Commands) {
        alert("请先生成IPv6地址");
        return;
      }
      
      // 解析命令字符串为数组
      let commandList: string[] = [];
      if (ipv6Commands.includes('\n')) {
        commandList = ipv6Commands.split('\n').filter(Boolean);
      } else if (ipv6Commands.includes(';')) {
        commandList = ipv6Commands.split(';').filter(Boolean).map(cmd => cmd.trim());
      } else {
        commandList = [ipv6Commands.trim()];
      }
      
      // 验证所有命令
      for (const cmd of commandList) {
        if (!cmd.includes('ip addr add') || !cmd.includes(' dev ')) {
          alert(`无效的IPv6命令: ${cmd}`);
          return;
        }
      }
      
      const response = await fetch("/api/network/ipv6", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          commands: commandList
        })
      });
      
      if (response.ok) {
        const data = await response.json();
        if (data.failedCount) {
          alert(`IPv6地址部分应用成功: ${commandList.length - data.failedCount}/${commandList.length}`);
        } else {
          alert(`IPv6地址已应用: ${commandList.length}个地址`);
        }
        fetchIpv6List();
      } else {
        const error = await response.json();
        alert(`应用IPv6地址失败: ${error.message}`);
      }
    } catch (error) {
      console.error("应用IPv6地址时出错", error);
      alert("应用IPv6地址时发生错误");
    } finally {
      setIsLoading(false);
    }
  };

  const createHeTunnel = async () => {
    if (heYaml.trim()) {
      // 直接 YAML 应用
      setIsLoading(true);
      try {
        const res = await fetch('/api/network/ipv6-tunnel', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ yaml: heYaml })
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.message || 'YAML 应用失败');
        await fetchSystemInfo();
        await fetchIpv6List();
        await fetchHeTunnelStatus();
        alert('YAML 已应用');
      } catch (e) {
        console.error('应用 HE YAML 失败', e);
        alert(`应用失败: ${e instanceof Error ? e.message : '未知错误'}`);
      } finally {
        setIsLoading(false);
      }
      return;
    }

    if (!heRemote || !heLocalIPv4 || !heClientIPv6 || !heServerIPv6) {
      alert('请填写 HE 隧道的所有参数，或粘贴完整 YAML');
      return;
    }
    setIsLoading(true);
    try {
      const res = await fetch('/api/network/ipv6-tunnel', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          remote: heRemote,
          local: heLocalIPv4,
          clientIPv6: heClientIPv6,
          serverIPv6: heServerIPv6
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || '创建隧道失败');
      await fetchSystemInfo();
      await fetchIpv6List();
      await fetchHeTunnelStatus();
      if (data.appliedVia) setHeAppliedVia(data.appliedVia);
      alert('HE 隧道创建完成');
    } catch (e) {
      console.error('创建 HE 隧道失败', e);
      alert(`创建失败: ${e instanceof Error ? e.message : '未知错误'}`);
    } finally {
      setIsLoading(false);
    }
  };

  const deleteHeTunnel = async () => {
    if (!confirm('确定删除 HE 隧道配置吗？')) return;
    setIsLoading(true);
    try {
      const res = await fetch('/api/network/ipv6-tunnel', { method: 'DELETE' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || '删除失败');
      await fetchSystemInfo();
      await fetchIpv6List();
      await fetchHeTunnelStatus();
      alert('HE 隧道已删除');
    } catch (e) {
      console.error('删除 HE 隧道失败', e);
      alert(`删除失败: ${e instanceof Error ? e.message : '未知错误'}`);
    } finally {
      setIsLoading(false);
    }
  };

  // 一键切换到 HE 隧道：生成+应用IPv6并重建Xray配置
  const switchToHeTunnel = async () => {
    if (!heStatus || !heStatus.ifaceUp) {
      alert('HE 隧道未就绪');
      return;
    }
    setIsLoading(true);
    try {
      const tunnelPrefix = (await (await fetch('/api/network/ipv6-tunnel')).json()).tunnelPrefix64 || heStatus.defaultV6;
      if (!tunnelPrefix || typeof tunnelPrefix !== 'string') {
        throw new Error('未能获取隧道 /64 前缀');
      }

      // 生成地址
      const genRes = await fetch('/api/network/ipv6-prefix', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prefix: tunnelPrefix, count: portCount, interface: 'he-ipv6' })
      });
      const genData = await genRes.json();
      if (!genRes.ok) throw new Error(genData.message || '生成IPv6失败');
      const tunnelCommands = Array.isArray(genData.commands) ? genData.commands : [genData.commands].filter(Boolean);
      if (!tunnelCommands.length) throw new Error('生成的IPv6命令为空');
      setIpv6Prefix(tunnelPrefix);
      setNetworkInterface('he-ipv6');
      setIpv6Commands(tunnelCommands.join('\n'));

      // 应用地址
      const applyRes = await fetch('/api/network/ipv6', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ commands: tunnelCommands })
      });
      const applyData = await applyRes.json();
      if (!applyRes.ok) throw new Error(applyData.message || '应用IPv6失败');

      // 重新应用 Xray 配置，强制携带隧道参数
      const cfgBody: any = {
        type: proxyType,
        startPort,
        ...(proxyType === 'socks' ? { socksUsername, socksPassword } : { uuid: uuid || undefined, wsPath }),
        ipv6Prefix: tunnelPrefix,
        ipv6Count: portCount,
        networkInterface: 'he-ipv6'
      };
      const cfgRes = await fetch('/api/xray/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(cfgBody)
      });
      const cfgData = await cfgRes.json();
      if (!cfgRes.ok) throw new Error(cfgData.message || '应用Xray配置失败');

      await fetchXrayStatus();
      await fetchConfigInfo();
      await fetchIpv6List();
      alert('已切换到 HE 隧道出站');
    } catch (e) {
      console.error('切换到 HE 隧道失败', e);
      alert(`切换失败: ${e instanceof Error ? e.message : '未知错误'}`);
    } finally {
      setIsLoading(false);
    }
  };

  const fetchHeTunnelStatus = async () => {
    try {
      const res = await fetch('/api/network/ipv6-tunnel');
      if (res.ok) {
        const data = await res.json();
        setHeStatus({ enabled: data.enabled, ifaceUp: data.ifaceUp, defaultV6: data.defaultV6, currentLocalIPv4: data.currentLocalIPv4, currentRemoteIPv4: data.currentRemoteIPv4, hasDefaultViaHe: data.hasDefaultViaHe });
        setHeMismatch(null);
        if (data.tunnelPrefix64) {
          if (!ipv6Prefix) setIpv6Prefix(data.tunnelPrefix64);
          if (!networkInterface) setNetworkInterface('he-ipv6');
        }
        // 自动识别不一致（如果 YAML/local 字段与实时内核不一致，仅前端层面提示）
        if (heLocalIPv4 && data.currentLocalIPv4 && heLocalIPv4 !== data.currentLocalIPv4) {
          setHeMismatch(prev => ({ ...(prev || {}), local: `当前隧道local为 ${data.currentLocalIPv4}，与目标 ${heLocalIPv4} 不一致` }));
        }
        if (heRemote && data.currentRemoteIPv4 && heRemote !== data.currentRemoteIPv4) {
          setHeMismatch(prev => ({ ...(prev || {}), remote: `当前隧道remote为 ${data.currentRemoteIPv4}，与目标 ${heRemote} 不一致` }));
        }
      }
    } catch (e) {
      console.error('获取HE隧道状态失败', e);
    }
  };

  // 复制链接到剪贴板
  const copyToClipboard = async (text: string, endpoint: string) => {
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard) {
        await navigator.clipboard.writeText(text);
        setCopiedLink(endpoint);
        setTimeout(() => setCopiedLink(""), 2000); // 2秒后清除复制状态
      } else {
        // 回退方案，使用传统方法
        const textarea = document.createElement('textarea');
        textarea.value = text;
        textarea.style.position = 'fixed';
        document.body.appendChild(textarea);
        textarea.focus();
        textarea.select();
        document.execCommand('copy');
        document.body.removeChild(textarea);
        setCopiedLink(endpoint);
        setTimeout(() => setCopiedLink(""), 2000);
      }
    } catch (err) {
      console.error('复制失败:', err);
      alert('复制失败，请手动复制');
    }
  };

  // 检测代理连接
  const checkEndpoint = async (endpoint: string) => {
    setCheckingEndpoint(endpoint);
    setCheckResults(prev => ({...prev, [endpoint]: null}));
    
    try {
      const [host, port] = endpoint.split(':');
      const response = await fetch(`/api/xray/check?host=${host}&port=${port}`);
      if (response.ok) {
        const data = await response.json();
        
        if (data.results && data.results[endpoint]) {
          const result = data.results[endpoint];
          setCheckResults(prev => ({
            ...prev, 
            [endpoint]: {
              status: result.status === 'success' ? '正常' : (result.status === 'timeout' ? '超时' : '失败'),
              delay: result.delay
            }
          }));
        } else {
          // 找不到特定端点的结果
          setCheckResults(prev => ({
            ...prev, 
            [endpoint]: {status: '未知', delay: -1}
          }));
        }
      } else {
        setCheckResults(prev => ({
          ...prev, 
          [endpoint]: {status: '检测失败', delay: -1}
        }));
      }
    } catch (error) {
      console.error('检测代理失败', error);
      setCheckResults(prev => ({
        ...prev, 
        [endpoint]: {status: '检测错误', delay: -1}
      }));
    } finally {
      setCheckingEndpoint("");
    }
  };

  // 批量检测所有IPv6代理
  const checkAllIpv6Proxies = async () => {
    const ipv6Endpoints = proxyLinks.filter(link => link.endpoint.includes(':'));
    if (ipv6Endpoints.length === 0) {
      alert('没有发现IPv6代理端点');
      return;
    }
    
    setIsLoading(true);
    
    try {
      // 为了UI响应更及时，我们每次只检测几个端点
      const batchSize = 3;
      for (let i = 0; i < ipv6Endpoints.length; i += batchSize) {
        const batch = ipv6Endpoints.slice(i, i + batchSize);
        await Promise.all(batch.map(item => checkEndpoint(item.endpoint)));
      }
      
      const failedCount = Object.values(checkResults)
        .filter(result => result && result.status !== '正常')
        .length;
      
      if (failedCount > 0) {
        alert(`检测完成，有${failedCount}个端点连接失败或超时`);
      } else {
        alert('所有IPv6端点检测正常！');
      }
      
    } catch (error) {
      console.error('批量检测IPv6代理失败', error);
      alert('批量检测失败');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="font-sans min-h-screen p-8 pb-20 gap-8 sm:p-20">
      <header className="mb-10">
        <h1 className="text-3xl font-bold mb-2">Xray 管理器</h1>
        <p className="text-gray-600 dark:text-gray-400">
          管理Xray代理、IPv6地址和端口配置
        </p>
      </header>
      
      <main className="grid grid-cols-1 md:grid-cols-2 gap-8">
        <section className="p-6 bg-white dark:bg-gray-800 rounded-lg shadow-sm">
          <h2 className="text-2xl font-bold mb-4">代理配置</h2>
          <form className="space-y-4" onSubmit={(e) => e.preventDefault()}>
            <div>
              <label className="block text-sm font-medium mb-1">代理类型</label>
              <div className="flex gap-4">
                <label className="flex items-center">
                  <input 
                    type="radio" 
                    name="proxyType" 
                    value="socks" 
                    checked={proxyType === "socks"}
                    onChange={handleProxyTypeChange}
                    className="mr-2" 
                  />
                  <span>SOCKS5</span>
                </label>
                <label className="flex items-center">
                  <input 
                    type="radio" 
                    name="proxyType" 
                    value="vmess" 
                    checked={proxyType === "vmess"}
                    onChange={handleProxyTypeChange}
                    className="mr-2" 
                  />
                  <span>VMess+WS</span>
                </label>
              </div>
            </div>
            
            <div>
              <label className="block text-sm font-medium mb-1">起始端口</label>
              <input 
                type="number" 
                value={startPort}
                onChange={(e) => setStartPort(Number(e.target.value))}
                className="w-full rounded-md border border-gray-300 dark:border-gray-700 px-3 py-2 bg-white dark:bg-gray-900"
              />
            </div>
            
            <div>
              <label className="block text-sm font-medium mb-1">端口数量</label>
              <input 
                type="number" 
                value={portCount}
                min="1"
                max="100"
                onChange={(e) => setPortCount(Number(e.target.value))}
                className="w-full rounded-md border border-gray-300 dark:border-gray-700 px-3 py-2 bg-white dark:bg-gray-900"
              />
              <p className="mt-1 text-xs text-gray-500">设置需要配置的端口数量，每个端口将分配一个独立IPv6地址</p>
            </div>
            
            {proxyType === "socks" && (
              <div className="socks-config">
                <label className="block text-sm font-medium mb-1">SOCKS 账号</label>
                <input 
                  type="text" 
                  value={socksUsername}
                  onChange={(e) => setSocksUsername(e.target.value)}
                  className="w-full rounded-md border border-gray-300 dark:border-gray-700 px-3 py-2 bg-white dark:bg-gray-900"
                />
                
                <label className="block text-sm font-medium mb-1 mt-4">SOCKS 密码</label>
                <input 
                  type="password" 
                  value={socksPassword}
                  onChange={(e) => setSocksPassword(e.target.value)}
                  className="w-full rounded-md border border-gray-300 dark:border-gray-700 px-3 py-2 bg-white dark:bg-gray-900"
                />
              </div>
            )}
            
            {proxyType === "vmess" && (
              <div className="vmess-config">
                <label className="block text-sm font-medium mb-1">UUID</label>
                <input 
                  type="text" 
                  value={uuid}
                  onChange={(e) => setUuid(e.target.value)}
                  placeholder="自动生成随机UUID"
                  className="w-full rounded-md border border-gray-300 dark:border-gray-700 px-3 py-2 bg-white dark:bg-gray-900"
                />
                
                <label className="block text-sm font-medium mb-1 mt-4">WebSocket 路径</label>
                <input 
                  type="text" 
                  value={wsPath}
                  onChange={(e) => setWsPath(e.target.value)}
                  className="w-full rounded-md border border-gray-300 dark:border-gray-700 px-3 py-2 bg-white dark:bg-gray-900"
                />
              </div>
            )}

            <div className="border-t border-gray-200 dark:border-gray-700 my-4 pt-4">
              <h3 className="text-lg font-medium mb-2">IPv6 出站配置</h3>
              <p className="text-xs text-gray-500 mb-3">使用IPv6前缀为每个代理生成独立IPv6地址</p>
              
              <div>
                <label className="block text-sm font-medium mb-1">IPv6 前缀</label>
                <div className="flex gap-2">
                  {ipv6Prefixes.length > 0 ? (
                    <select
                      value={ipv6Prefix}
                      onChange={(e) => setIpv6Prefix(e.target.value)}
                      className="flex-1 rounded-md border border-gray-300 dark:border-gray-700 px-3 py-2 bg-white dark:bg-gray-900"
                    >
                      <option value="">请选择IPv6前缀</option>
                      {ipv6Prefixes.map((prefix, index) => (
                        <option key={index} value={prefix}>{prefix}</option>
                      ))}
                    </select>
                  ) : (
                    <input
                      type="text"
                      value={ipv6Prefix}
                      onChange={(e) => setIpv6Prefix(e.target.value)}
                      placeholder="例如：2001:db8::/64"
                      className="flex-1 rounded-md border border-gray-300 dark:border-gray-700 px-3 py-2 bg-white dark:bg-gray-900"
                    />
                  )}
                  <button
                    type="button"
                    onClick={fetchSystemInfo}
                    className="px-3 py-2 bg-gray-200 hover:bg-gray-300 dark:bg-gray-700 dark:hover:bg-gray-600 rounded-md"
                    title="刷新系统信息"
                  >
                    刷新
                  </button>
                </div>
              </div>
              
              <div className="mt-3">
                <label className="block text-sm font-medium mb-1">生成数量</label>
                <input 
                  type="number" 
                  value={portCount}
                  onChange={(e) => {
                    const newValue = Number(e.target.value);
                    setPortCount(newValue);
                    setIpv6Count(newValue); // 同步两个数量值
                  }}
                  min="1" 
                  max="100"
                  className="w-full rounded-md border border-gray-300 dark:border-gray-700 px-3 py-2 bg-white dark:bg-gray-900"
                />
                <p className="mt-1 text-xs text-gray-500">此数值应与上方端口数量一致，确保每个端口有独立IPv6</p>
              </div>
              
              <div className="mt-3">
                <label className="block text-sm font-medium mb-1">网卡名称</label>
                <select
                  value={networkInterface}
                  onChange={(e) => setNetworkInterface(e.target.value)}
                  className="w-full rounded-md border border-gray-300 dark:border-gray-700 px-3 py-2 bg-white dark:bg-gray-900"
                >
                  <option value="">请选择网络接口</option>
                  {availableInterfaces.map((iface, index) => (
                    <option key={index} value={iface}>{iface}</option>
                  ))}
                </select>
                {availableInterfaces.length === 0 && (
                  <input
                    type="text"
                    value={networkInterface}
                    onChange={(e) => setNetworkInterface(e.target.value)}
                    placeholder="例如：ens3"
                    className="mt-2 w-full rounded-md border border-gray-300 dark:border-gray-700 px-3 py-2 bg-white dark:bg-gray-900"
                  />
                )}
              </div>
            </div>
            
            <button
              type="button"
              onClick={handleApplyConfig}
              disabled={isLoading}
              className="rounded-full bg-blue-600 text-white px-4 py-2 font-medium hover:bg-blue-700 transition-colors disabled:bg-blue-400"
            >
              {isLoading ? "处理中..." : "应用配置"}
            </button>
          </form>
        </section>
        
        <section className="p-6 bg-white dark:bg-gray-800 rounded-lg shadow-sm">
          <h2 className="text-2xl font-bold mb-4">IPv6 管理</h2>
          <div className="mb-4 p-4 bg-blue-50 dark:bg-blue-900/20 rounded-md">
            <h3 className="text-lg font-medium mb-2">IPv6伪装说明</h3>
            <p className="text-sm mb-2">1. 您可以在此页面生成多个IPv6地址，为每个代理端口分配独立IPv6</p>
            <p className="text-sm mb-2">2. 在代理配置中填写相同的IPv6前缀，可让系统自动生成并应用IPv6地址</p>
            <p className="text-sm mb-2">3. 使用IPv6可以避免端口限制，实现"无限"代理地址</p>
            <p className="text-sm">4. 使用前请确保您的服务器支持IPv6，并且分配了IPv6前缀</p>
          </div>
          <div className="space-y-4">
            <div>
              <label className="block text-sm font-medium mb-1">IPv6 前缀</label>
              <div className="flex gap-2">
                {ipv6Prefixes.length > 0 ? (
                  <select
                    value={ipv6Prefix}
                    onChange={(e) => setIpv6Prefix(e.target.value)}
                    className="flex-1 rounded-md border border-gray-300 dark:border-gray-700 px-3 py-2 bg-white dark:bg-gray-900"
                  >
                    <option value="">请选择IPv6前缀</option>
                    {ipv6Prefixes.map((prefix, index) => (
                      <option key={index} value={prefix}>{prefix}</option>
                    ))}
                  </select>
                ) : (
                  <input
                    type="text"
                    value={ipv6Prefix}
                    onChange={(e) => setIpv6Prefix(e.target.value)}
                    placeholder="例如：2001:db8::/64"
                    className="flex-1 rounded-md border border-gray-300 dark:border-gray-700 px-3 py-2 bg-white dark:bg-gray-900"
                  />
                )}
                <button
                  type="button"
                  onClick={fetchSystemInfo}
                  className="px-3 py-2 bg-gray-200 hover:bg-gray-300 dark:bg-gray-700 dark:hover:bg-gray-600 rounded-md"
                  title="刷新系统信息"
                >
                  刷新
                </button>
              </div>
            </div>
            
            <div>
              <label className="block text-sm font-medium mb-1">生成数量</label>
              <input 
                type="number" 
                value={portCount}
                onChange={(e) => {
                  const newValue = Number(e.target.value);
                  setPortCount(newValue);
                  setIpv6Count(newValue); // 同步两个数量值
                }}
                min="1" 
                max="100"
                className="w-full rounded-md border border-gray-300 dark:border-gray-700 px-3 py-2 bg-white dark:bg-gray-900"
              />
            </div>
            
            <div>
              <label className="block text-sm font-medium mb-1">网卡名称</label>
              <select
                value={networkInterface}
                onChange={(e) => setNetworkInterface(e.target.value)}
                className="w-full rounded-md border border-gray-300 dark:border-gray-700 px-3 py-2 bg-white dark:bg-gray-900"
              >
                <option value="">请选择网络接口</option>
                {availableInterfaces.map((iface, index) => (
                  <option key={index} value={iface}>{iface}</option>
                ))}
              </select>
              {availableInterfaces.length === 0 && (
                <input
                  type="text"
                  value={networkInterface}
                  onChange={(e) => setNetworkInterface(e.target.value)}
                  placeholder="例如：ens3"
                  className="mt-2 w-full rounded-md border border-gray-300 dark:border-gray-700 px-3 py-2 bg-white dark:bg-gray-900"
                />
              )}
            </div>
            
            <div className="flex gap-2">
              <button
                type="button"
                onClick={handleGenerateIpv6}
                disabled={isLoading}
                className="rounded-full bg-blue-600 text-white px-4 py-2 font-medium hover:bg-blue-700 transition-colors disabled:bg-blue-400"
              >
                {isLoading ? "处理中..." : "生成IPv6"}
              </button>
              
              <button
                type="button"
                onClick={handleApplyIpv6}
                disabled={isLoading || !ipv6Commands}
                className="rounded-full bg-green-600 text-white px-4 py-2 font-medium hover:bg-green-700 transition-colors disabled:bg-green-400"
              >
                {isLoading ? "处理中..." : "应用IPv6"}
              </button>

              <button
                type="button"
                onClick={handleOneClickIPv6}
                disabled={isLoading}
                className="rounded-full bg-purple-600 text-white px-4 py-2 font-medium hover:bg-purple-700 transition-colors disabled:bg-purple-400"
              >
                {isLoading ? "处理中..." : "一键生成并应用"}
              </button>
            </div>
            
            <div className="mt-4">
              <label className="block text-sm font-medium mb-1">生成的IPv6命令</label>
              <textarea
                className="w-full h-32 rounded-md border border-gray-300 dark:border-gray-700 px-3 py-2 bg-white dark:bg-gray-900"
                value={ipv6Commands}
                onChange={(e) => setIpv6Commands(e.target.value)}
                readOnly={!ipv6Commands}
              ></textarea>
            </div>
          </div>
        </section>
        
        {/* 新增: 代理链接部分 */}
        <section className="p-6 bg-white dark:bg-gray-800 rounded-lg shadow-sm md:col-span-2">
          <h2 className="text-2xl font-bold mb-4 flex justify-between items-center">
            <span>代理链接</span>
            <button
              onClick={checkAllIpv6Proxies}
              disabled={isLoading || proxyLinks.filter(link => link.endpoint.includes(':')).length === 0}
              className="text-sm px-3 py-1 rounded-full bg-blue-600 text-white hover:bg-blue-700 transition-colors disabled:bg-blue-400"
            >
              测试所有IPv6
            </button>
          </h2>
          <div className="space-y-4">
            {proxyLinks.length > 0 ? (
              <>
                <div className="mb-4 p-4 bg-blue-50 dark:bg-blue-900/20 rounded-md">
                  <h3 className="text-lg font-medium mb-2">使用说明</h3>
                  <p className="text-sm mb-2">1. 复制下方链接，导入到支持的客户端软件中</p>
                  <p className="text-sm mb-2">2. 确保您的设备可以访问到当前服务器的IP地址</p>
                  <p className="text-sm">3. 如果在远程设备使用，请确保服务器的防火墙已开放相应端口</p>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {proxyLinks.map((item, index) => (
                    <div 
                      key={index} 
                      className="p-4 border border-gray-200 dark:border-gray-700 rounded-md flex justify-between items-center"
                    >
                      <div className="overflow-hidden">
                        <p className="font-medium">{item.endpoint}</p>
                        <p className="text-xs text-gray-500 truncate w-full">{item.link}</p>
                      </div>
                      <div className="flex space-x-1">
                        <button
                          onClick={() => checkEndpoint(item.endpoint)}
                          disabled={checkingEndpoint === item.endpoint}
                          className={`px-3 py-1.5 rounded-md ${
                            checkingEndpoint === item.endpoint
                              ? "bg-yellow-500 text-white"
                              : (() => {
                                  const result = checkResults[item.endpoint];
                                  if (!result) return "bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700";
                                  return result.status === '正常'
                                    ? "bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-300"
                                    : result.status === '超时'
                                      ? "bg-orange-100 text-orange-800 dark:bg-orange-900/30 dark:text-orange-300"
                                      : "bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-300";
                                })()
                          }`}
                        >
                          {checkingEndpoint === item.endpoint 
                            ? "检测中..." 
                            : (() => {
                                const result = checkResults[item.endpoint];
                                if (!result) return "测试";
                                return result.status === '正常' 
                                  ? `${result.delay}ms` 
                                  : result.status === '超时' ? "超时" : "失败";
                              })()
                          }
                        </button>
                        <button
                          onClick={() => copyToClipboard(item.link, item.endpoint)}
                          className={`px-3 py-1.5 rounded-md ${
                            copiedLink === item.endpoint 
                              ? "bg-green-500 text-white" 
                              : "bg-gray-200 dark:bg-gray-700 hover:bg-gray-300 dark:hover:bg-gray-600"
                          }`}
                        >
                          {copiedLink === item.endpoint ? "已复制" : "复制"}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </>
            ) : (
              <p className="text-gray-500">暂无代理链接，请先配置代理</p>
            )}
          </div>
        </section>
        
        <section className="p-6 bg-white dark:bg-gray-800 rounded-lg shadow-sm md:col-span-2">
          <h2 className="text-2xl font-bold mb-4">IPv6 隧道（HE.NET）</h2>
          <div className="space-y-4">
            <div className="mb-2 text-sm text-gray-600 dark:text-gray-300">
              当设备没有原生 IPv6 时，可以通过 HE 的 6in4 隧道获得可用 IPv6。创建后，系统会将隧道地址加入路由，并可用于代理出站。
            </div>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={useHeTunnel} onChange={(e) => setUseHeTunnel(e.target.checked)} />
              <span>启用隧道配置面板</span>
              {heStatus?.ifaceUp && (
                <span className="ml-2 text-xs px-2 py-0.5 rounded bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-300">隧道已就绪</span>
              )}
            </label>

            {useHeTunnel && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="md:col-span-2">
                  <label className="block text-sm font-medium mb-1">粘贴完整 netplan YAML（可选）</label>
                  <textarea
                    className="w-full h-36 rounded-md border border-gray-300 dark:border-gray-700 px-3 py-2 bg-white dark:bg-gray-900"
                    placeholder={"network:\n  version: 2\n  tunnels:\n    he-ipv6:\n      mode: sit\n      remote: 216.66.86.114\n      local: 94.103.172.1\n      addresses:\n        - \"2001:470:6c:184::2/64\"\n      routes:\n        - to: default\n          via: \"2001:470:6c:184::1\""}
                    value={heYaml}
                    onChange={(e) => setHeYaml(e.target.value)}
                  />
                </div>
                {/* 不一致提示与一键修复 */}
                {heStatus && (
                  <div className={`md:col-span-2 p-3 rounded border text-sm ${heStatus.hasDefaultViaHe ? 'border-green-200 bg-green-50 dark:bg-green-900/10' : 'border-yellow-200 bg-yellow-50 dark:bg-yellow-900/10'}`}>
                    <div>当前隧道参数：remote {heStatus.currentRemoteIPv4 || '-'}，local {heStatus.currentLocalIPv4 || '-'}，默认路由经 he-ipv6：{heStatus.hasDefaultViaHe ? '是' : '否'}</div>
                    {heMismatch && (
                      <div className="mt-1 text-yellow-700 dark:text-yellow-300">
                        {heMismatch.local && <div>{heMismatch.local}</div>}
                        {heMismatch.remote && <div>{heMismatch.remote}</div>}
                      </div>
                    )}
                    <div className="mt-2 flex gap-2">
                      <button
                        type="button"
                        onClick={async () => {
                          if (!heRemote || !heLocalIPv4 || !heClientIPv6 || !heServerIPv6) {
                            alert('请先填写完整隧道参数');
                            return;
                          }
                          setIsLoading(true);
                          try {
                            const res = await fetch('/api/network/ipv6-tunnel', {
                              method: 'POST',
                              headers: { 'Content-Type': 'application/json' },
                              body: JSON.stringify({ remote: heRemote, local: heLocalIPv4, clientIPv6: heClientIPv6, serverIPv6: heServerIPv6, force: true })
                            });
                            const data = await res.json();
                            if (!res.ok) throw new Error(data.message || '修复失败');
                            setHeAppliedVia(data.appliedVia || '');
                            await fetchHeTunnelStatus();
                            alert('隧道已一键修复并应用');
                          } catch (e) {
                            alert(`修复失败: ${e instanceof Error ? e.message : '未知错误'}`);
                          } finally {
                            setIsLoading(false);
                          }
                        }}
                        className="rounded-full bg-indigo-600 text-white px-4 py-2 font-medium hover:bg-indigo-700 transition-colors disabled:bg-indigo-400"
                        disabled={isLoading}
                      >
                        {isLoading ? '处理中...' : '一键修复隧道（覆盖内核参数）'}
                      </button>
                      {heAppliedVia && <span className="text-xs text-gray-500 self-center">最近应用方式：{heAppliedVia}</span>}
                    </div>
                  </div>
                )}
                <div className="flex gap-2 md:col-span-2">
                  <button
                    type="button"
                    onClick={createHeTunnel}
                    disabled={isLoading}
                    className="rounded-full bg-blue-600 text-white px-4 py-2 font-medium hover:bg-blue-700 transition-colors disabled:bg-blue-400"
                  >
                    {isLoading ? '处理中...' : '创建/更新隧道并应用'}
                  </button>
                  <button
                    type="button"
                    onClick={deleteHeTunnel}
                    disabled={isLoading}
                    className="rounded-full bg-red-600 text-white px-4 py-2 font-medium hover:bg-red-700 transition-colors disabled:bg-red-400"
                  >
                    {isLoading ? '处理中...' : '删除隧道配置'}
                  </button>
                  <button
                    type="button"
                    onClick={switchToHeTunnel}
                    disabled={isLoading || !(heStatus && heStatus.ifaceUp)}
                    className="rounded-full bg-green-600 text-white px-4 py-2 font-medium hover:bg-green-700 transition-colors disabled:bg-green-400"
                  >
                    {isLoading ? '处理中...' : '一键切换到HE隧道出站'}
                  </button>
                  <button
                    type="button"
                    onClick={fetchHeTunnelStatus}
                    className="rounded-full bg-gray-200 dark:bg-gray-700 px-4 py-2 hover:bg-gray-300 dark:hover:bg-gray-600"
                  >
                    刷新状态
                  </button>
                </div>
              </div>
            )}

            {heStatus && (
              <div className="text-sm text-gray-600 dark:text-gray-300">
                <div>启用: {heStatus.enabled ? '是' : '否'}，接口: he-ipv6，状态: {heStatus.ifaceUp ? 'UP' : 'DOWN'}</div>
                {heStatus.defaultV6 && <div>默认 IPv6 网关: {heStatus.defaultV6}</div>}
                {heStatus.currentLocalIPv4 && heStatus.currentRemoteIPv4 && (
                  <div>内核隧道: local {heStatus.currentLocalIPv4} / remote {heStatus.currentRemoteIPv4}</div>
                )}
                {heStatus.hasDefaultViaHe !== undefined && (
                  <div>默认路由经 he-ipv6: {heStatus.hasDefaultViaHe ? '是' : '否'}</div>
                )}
              </div>
            )}
          </div>
        </section>
        
        <section className="p-6 bg-white dark:bg-gray-800 rounded-lg shadow-sm md:col-span-2">
          <h2 className="text-2xl font-bold mb-4">代理状态</h2>
          <div className="space-y-4">
            <div className="flex items-center gap-2">
              <div className={`w-3 h-3 rounded-full ${
                xrayStatus === "运行中" ? "bg-green-500" : 
                xrayStatus === "已停止" ? "bg-red-500" :
                xrayStatus === "启动中" ? "bg-yellow-500" :
                xrayStatus === "停止中" ? "bg-orange-500" : 
                xrayStatus === "启动失败" ? "bg-pink-500" : "bg-gray-500"
              }`}></div>
              <span className="flex items-center">
                Xray 状态: {xrayStatus}
                {serviceDetails && (
                  <button 
                    onClick={() => setShowServiceDetails(!showServiceDetails)}
                    className="ml-2 text-xs text-blue-500 hover:underline"
                  >
                    {showServiceDetails ? "隐藏详情" : "查看详情"}
                  </button>
                )}
              </span>
              <div className="ml-auto flex gap-2">
                <button
                  onClick={() => handleXrayControl(xrayStatus === "运行中" ? "stop" : "start")}
                  disabled={isLoading || xrayStatus === "启动中" || xrayStatus === "停止中"}
                  className={`px-3 py-1 rounded-md text-white ${
                    xrayStatus === "运行中" 
                      ? "bg-red-500 hover:bg-red-600" 
                      : xrayStatus === "已停止"
                        ? "bg-green-500 hover:bg-green-600"
                        : "bg-gray-400"
                  } disabled:opacity-50`}
                >
                  {isLoading ? "处理中..." : 
                   xrayStatus === "运行中" ? "停止服务" : 
                   xrayStatus === "已停止" ? "启动服务" :
                   xrayStatus === "启动中" ? "启动中..." :
                   xrayStatus === "停止中" ? "停止中..." : "加载中..."}
                </button>
                <button
                  onClick={() => handleXrayControl("restart")}
                  disabled={isLoading || xrayStatus === "启动中" || xrayStatus === "停止中" || xrayStatus === "已停止"}
                  className="px-3 py-1 rounded-md text-white bg-blue-500 hover:bg-blue-600 disabled:opacity-50"
                >
                  重启
                </button>
                <button
                  onClick={handleResetAndReapplyConfig}
                  disabled={isLoading}
                  className="px-3 py-1 rounded-md text-white bg-purple-500 hover:bg-purple-600 disabled:opacity-50"
                >
                  重置配置
                </button>
              </div>
            </div>
            
            <div>
              <h3 className="text-xl font-semibold mb-2">代理配置信息</h3>
              <div className="bg-gray-100 dark:bg-gray-900 p-4 rounded-md">
                <pre className="whitespace-pre-wrap">{configInfo}</pre>
              </div>
            </div>
            
            {showServiceDetails && (
              <div>
                <h3 className="text-xl font-semibold mb-2">服务详细信息</h3>
                <div className="bg-gray-100 dark:bg-gray-900 p-4 rounded-md max-h-96 overflow-auto">
                  <pre className="whitespace-pre-wrap text-xs">{serviceDetails}</pre>
                </div>
              </div>
            )}
            
            <div>
              <h3 className="text-xl font-semibold mb-2">已配置的IPv6地址</h3>
              <div className="bg-gray-100 dark:bg-gray-900 p-4 rounded-md">
                <pre className="whitespace-pre-wrap">{ipv6List}</pre>
              </div>
            </div>
          </div>
        </section>
      </main>
      
      <footer className="mt-16 text-center text-sm text-gray-500">
        <p>Xray 管理器 &copy; 2023</p>
      </footer>
    </div>
  );
}
