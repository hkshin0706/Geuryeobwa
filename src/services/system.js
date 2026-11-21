// 서버/네트워크 정보: 사설 IP, EC2 인스턴스 메타데이터, 리소스 사용량
const os = require('os');

const VIRTUAL_IF = /vethernet|vmware|virtualbox|vbox|hamachi|wsl|docker|loopback|tailscale|zerotier|hyper-v/i;

function ipv4List() {
  return Object.entries(os.networkInterfaces())
    .flatMap(([name, list]) => (list || []).filter((i) => i.family === 'IPv4' && !i.internal).map((i) => ({ name, address: i.address })));
}

/** 같은 Wi-Fi의 휴대폰이 접속할 수 있는 이 PC의 사설 IPv4 (가상 어댑터 제외, Wi-Fi 우선) */
function lanIp() {
  const rank = ({ name, address: ip }) => (/wi-?fi|wlan|wireless|en0/i.test(name) ? 0 : 10)
    + (ip.startsWith('192.168.') ? 0 : ip.startsWith('10.') ? 1 : /^172\.(1[6-9]|2\d|3[01])\./.test(ip) ? 2 : 5);
  return ipv4List().filter((i) => !VIRTUAL_IF.test(i.name)).sort((a, b) => rank(a) - rank(b))[0]?.address ?? null;
}

// EC2 인스턴스 메타데이터 (IMDSv2) - 로컬에서는 null
let ec2Meta = null;
async function loadEc2Meta() {
  const base = 'http://169.254.169.254/latest';
  const opt = (extra = {}) => ({ signal: AbortSignal.timeout(800), ...extra });
  try {
    const token = await (await fetch(`${base}/api/token`, opt({ method: 'PUT', headers: { 'X-aws-ec2-metadata-token-ttl-seconds': '21600' } }))).text();
    const get = async (p) => (await fetch(`${base}/meta-data/${p}`, opt({ headers: { 'X-aws-ec2-metadata-token': token } }))).text();
    const [instanceId, instanceType, az, localIp, publicIp] = await Promise.all(
      ['instance-id', 'instance-type', 'placement/availability-zone', 'local-ipv4', 'public-ipv4'].map((p) => get(p).catch(() => null)),
    );
    ec2Meta = { instanceId, instanceType, az, localIp, publicIp };
  } catch { ec2Meta = null; }
}
loadEc2Meta();

const startedAt = Date.now();
function serverInfo() {
  const mem = process.memoryUsage();
  return {
    hostname: os.hostname(),
    platform: `${os.type()} ${os.release()}`,
    node: process.version,
    uptime: process.uptime(),
    startedAt,
    cpus: os.cpus().length,
    loadavg: os.loadavg(),
    memTotal: os.totalmem(),
    memFree: os.freemem(),
    rss: mem.rss,
    heapUsed: mem.heapUsed,
    ips: ipv4List(),
    ec2: ec2Meta,
  };
}

module.exports = { lanIp, serverInfo };
