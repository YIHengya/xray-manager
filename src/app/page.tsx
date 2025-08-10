"use client";

import Image from "next/image";
import { useState, FormEvent, useEffect } from "react";

export default function Home() {
  const [proxyType, setProxyType] = useState("socks");
  const [startPort, setStartPort] = useState(20000);
  const [socksUsername, setSocksUsername] = useState("userb");
  const [socksPassword, setSocksPassword] = useState("passwordb");
  const [uuid, setUuid] = useState("");
  const [wsPath, setWsPath] = useState("/ws");
  const [ipv6Prefix, setIpv6Prefix] = useState("");
  const [ipv6Count, setIpv6Count] = useState(5);
  const [networkInterface, setNetworkInterface] = useState("eth0");
  const [ipv6Commands, setIpv6Commands] = useState("");
  const [xrayStatus, setXrayStatus] = useState("未知");
  const [configInfo, setConfigInfo] = useState("暂无配置信息");
  const [ipv6List, setIpv6List] = useState("暂无IPv6地址");
  const [isLoading, setIsLoading] = useState(false);
  const [isChecking, setIsChecking] = useState(false);
  const [proxyStatus, setProxyStatus] = useState<{[key: string]: {delay: number, status: string}}>({});
  const [exportFormat, setExportFormat] = useState("json");
  const [proxyLinks, setProxyLinks] = useState<{endpoint: string, link: string}[]>([]);
  const [copiedLink, setCopiedLink] = useState("");

  useEffect(() => {
    // 加载初始状态
    fetchXrayStatus();
    fetchConfigInfo();
    fetchIpv6List();
  }, []);

  const fetchXrayStatus = async () => {
    try {
      const response = await fetch("/api/xray/status");
      if (response.ok) {
        const data = await response.json();
        setXrayStatus(data.status === "running" ? "运行中" : "已停止");
      }
    } catch (error) {
      console.error("获取Xray状态失败", error);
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
          : { uuid: uuid || undefined, wsPath })
      };
      
      const response = await fetch("/api/xray/config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(configData)
      });
      
      if (response.ok) {
        const data = await response.json();
        alert("配置应用成功");
        fetchXrayStatus();
        fetchConfigInfo();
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
      
      const response = await fetch("/api/network/ipv6-prefix", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prefix: ipv6Prefix,
          count: ipv6Count,
          interface: networkInterface
        })
      });
      
      if (response.ok) {
        const data = await response.json();
        setIpv6Commands(data.commands);
        alert("IPv6地址已生成");
        fetchIpv6List();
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

  const handleApplyIpv6 = async () => {
    setIsLoading(true);
    try {
      if (!ipv6Commands) {
        alert("请先生成IPv6地址");
        return;
      }
      
      const response = await fetch("/api/network/ipv6", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          commands: ipv6Commands
        })
      });
      
      if (response.ok) {
        alert("IPv6地址已应用");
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

  // 导出配置功能
  const handleExportConfig = async () => {
    try {
      const response = await fetch(`/api/xray/config/export?format=${exportFormat}`);
      
      if (response.ok) {
        const data = await response.blob();
        const url = window.URL.createObjectURL(data);
        const a = document.createElement('a');
        a.style.display = 'none';
        a.href = url;
        a.download = `xray-config.${exportFormat}`;
        document.body.appendChild(a);
        a.click();
        window.URL.revokeObjectURL(url);
        a.remove();
      } else {
        const error = await response.json();
        alert(`导出配置失败: ${error.message}`);
      }
    } catch (error) {
      console.error("导出配置时出错", error);
      alert("导出配置时发生错误");
    }
  };

  // 检测代理可用性功能
  const handleCheckProxy = async () => {
    setIsChecking(true);
    setProxyStatus({});
    try {
      const response = await fetch("/api/xray/check");
      
      if (response.ok) {
        const data = await response.json();
        setProxyStatus(data.results);
      } else {
        const error = await response.json();
        alert(`检测代理可用性失败: ${error.message}`);
      }
    } catch (error) {
      console.error("检测代理可用性时出错", error);
      alert("检测代理可用性时发生错误");
    } finally {
      setIsChecking(false);
    }
  };

  // 复制链接到剪贴板
  const copyToClipboard = async (text: string, endpoint: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedLink(endpoint);
      setTimeout(() => setCopiedLink(""), 2000); // 2秒后清除复制状态
    } catch (err) {
      console.error('复制失败:', err);
      alert('复制失败，请手动复制');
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
          <div className="space-y-4">
            <div>
              <label className="block text-sm font-medium mb-1">IPv6 前缀</label>
              <input 
                type="text" 
                value={ipv6Prefix}
                onChange={(e) => setIpv6Prefix(e.target.value)}
                placeholder="例如：2001:475:35:3f4::/64"
                className="w-full rounded-md border border-gray-300 dark:border-gray-700 px-3 py-2 bg-white dark:bg-gray-900"
              />
            </div>
            
            <div>
              <label className="block text-sm font-medium mb-1">生成数量</label>
              <input 
                type="number" 
                value={ipv6Count}
                onChange={(e) => setIpv6Count(Number(e.target.value))}
                min="1" 
                max="100"
                className="w-full rounded-md border border-gray-300 dark:border-gray-700 px-3 py-2 bg-white dark:bg-gray-900"
              />
            </div>
            
            <div>
              <label className="block text-sm font-medium mb-1">网卡名称</label>
              <input 
                type="text" 
                value={networkInterface}
                onChange={(e) => setNetworkInterface(e.target.value)}
                className="w-full rounded-md border border-gray-300 dark:border-gray-700 px-3 py-2 bg-white dark:bg-gray-900"
              />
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
          <h2 className="text-2xl font-bold mb-4">代理链接</h2>
          <div className="space-y-4">
            {proxyLinks.length > 0 ? (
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
                    <button
                      onClick={() => copyToClipboard(item.link, item.endpoint)}
                      className={`ml-2 px-3 py-1.5 rounded-md ${
                        copiedLink === item.endpoint 
                          ? "bg-green-500 text-white" 
                          : "bg-gray-200 dark:bg-gray-700 hover:bg-gray-300 dark:hover:bg-gray-600"
                      }`}
                    >
                      {copiedLink === item.endpoint ? "已复制" : "复制"}
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-gray-500">暂无代理链接，请先配置代理</p>
            )}
          </div>
        </section>
        
        {/* 配置导出和检测部分 */}
        <section className="p-6 bg-white dark:bg-gray-800 rounded-lg shadow-sm md:col-span-2">
          <h2 className="text-2xl font-bold mb-4">配置导出与检测</h2>
          <div className="space-y-4">
            <div>
              <h3 className="text-xl font-semibold mb-2">配置导出</h3>
              <div className="flex items-center gap-4 mb-4">
                <select
                  value={exportFormat}
                  onChange={(e) => setExportFormat(e.target.value)}
                  className="rounded-md border border-gray-300 dark:border-gray-700 px-3 py-2 bg-white dark:bg-gray-900"
                >
                  <option value="json">JSON格式</option>
                  <option value="txt">文本格式</option>
                  <option value="toml">TOML格式</option>
                </select>
                <button
                  type="button"
                  onClick={handleExportConfig}
                  className="rounded-full bg-purple-600 text-white px-4 py-2 font-medium hover:bg-purple-700 transition-colors"
                >
                  一键导出配置
                </button>
              </div>
            </div>
            
            <div>
              <h3 className="text-xl font-semibold mb-2">代理可用性检测</h3>
              <button
                type="button"
                onClick={handleCheckProxy}
                disabled={isChecking}
                className="rounded-full bg-orange-600 text-white px-4 py-2 font-medium hover:bg-orange-700 transition-colors disabled:bg-orange-400 mb-4"
              >
                {isChecking ? "检测中..." : "检测代理可用性"}
              </button>
              
              {Object.keys(proxyStatus).length > 0 && (
                <div className="bg-gray-100 dark:bg-gray-900 p-4 rounded-md">
                  <h4 className="font-semibold mb-2">检测结果</h4>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {Object.entries(proxyStatus).map(([endpoint, result]) => (
                      <div 
                        key={endpoint}
                        className={`p-3 rounded-md border ${
                          result.status === "success" ? "border-green-500 bg-green-50 dark:bg-green-900/20" : "border-red-500 bg-red-50 dark:bg-red-900/20"
                        }`}
                      >
                        <p className="font-medium">{endpoint}</p>
                        <div className="flex justify-between items-center mt-1">
                          <span className={result.status === "success" ? "text-green-600 dark:text-green-400" : "text-red-600 dark:text-red-400"}>
                            {result.status === "success" ? `延迟: ${result.delay}ms` : "连接失败"}
                          </span>
                          <div className={`w-3 h-3 rounded-full ${
                            result.status === "success" ? "bg-green-500" : "bg-red-500"
                          }`}></div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </section>
        
        <section className="p-6 bg-white dark:bg-gray-800 rounded-lg shadow-sm md:col-span-2">
          <h2 className="text-2xl font-bold mb-4">代理状态</h2>
          <div className="space-y-4">
            <div className="flex items-center gap-2">
              <div className={`w-3 h-3 rounded-full ${xrayStatus === "运行中" ? "bg-green-500" : "bg-red-500"}`}></div>
              <span>Xray 状态: {xrayStatus}</span>
            </div>
            
            <div>
              <h3 className="text-xl font-semibold mb-2">代理配置信息</h3>
              <div className="bg-gray-100 dark:bg-gray-900 p-4 rounded-md">
                <pre className="whitespace-pre-wrap">{configInfo}</pre>
              </div>
            </div>
            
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
