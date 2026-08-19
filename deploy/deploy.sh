#!/bin/bash
# ============================================
# 饮食冲突协调引擎 - 腾讯云轻量应用服务器部署脚本
# ============================================
set -e

# ===== 配置项 =====
REPO_URL="https://github.com/liuxiaotao3133-droid/diet-conflict-engine.git"
APP_DIR="/opt/diet-engine"
APP_PORT=3000
DOMAIN=""  # 如有域名请填写，例如: diet.example.com

# DeepSeek API 配置（部署后请修改为真实值）
DEEPSEEK_API_KEY="${DEEPSEEK_API_KEY:-your-api-key-here}"
DEEPSEEK_BASE_URL="${DEEPSEEK_BASE_URL:-https://api.deepseek.com}"
DEEPSEEK_MODEL="${DEEPSEEK_MODEL:-deepseek-chat}"
CORS_ORIGIN="${CORS_ORIGIN:-*}"

echo "=========================================="
echo "  饮食冲突协调引擎 - 部署脚本"
echo "=========================================="

# ===== 1. 系统更新 =====
echo "[1/8] 系统更新..."
apt-get update -y && apt-get upgrade -y

# ===== 2. 安装 Node.js 20 LTS =====
echo "[2/8] 安装 Node.js 20 LTS..."
if ! command -v node &> /dev/null; then
  curl -fsSL https://deb.nodesource.com/setup_20.x | bash -
  apt-get install -y nodejs
fi
node --version
npm --version

# ===== 3. 安装 PM2 进程管理器 =====
echo "[3/8] 安装 PM2..."
npm install -g pm2

# ===== 4. 安装 Nginx =====
echo "[4/8] 安装 Nginx..."
apt-get install -y nginx

# ===== 5. 克隆项目代码 =====
echo "[5/8] 克隆项目代码..."
if [ -d "$APP_DIR" ]; then
  cd "$APP_DIR"
  git pull origin main
else
  git clone "$REPO_URL" "$APP_DIR"
  cd "$APP_DIR"
fi

# ===== 6. 安装依赖 =====
echo "[6/8] 安装项目依赖..."
npm install --production

# ===== 7. 配置环境变量 =====
echo "[7/8] 配置环境变量..."
cat > "$APP_DIR/.env" << EOF
PORT=$APP_PORT
DEEPSEEK_API_KEY=$DEEPSEEK_API_KEY
DEEPSEEK_BASE_URL=$DEEPSEEK_BASE_URL
DEEPSEEK_MODEL=$DEEPSEEK_MODEL
CORS_ORIGIN=$CORS_ORIGIN
BODY_LIMIT_MB=0.5
EOF

# ===== 8. 配置 PM2 =====
echo "[8/8] 配置 PM2 进程管理..."
pm2 delete diet-engine 2>/dev/null || true
pm2 start src/index.js --name diet-engine
pm2 save
pm2 startup -y

# ===== 配置 Nginx 反向代理 =====
echo "配置 Nginx 反向代理..."
SERVER_NAME="${DOMAIN:-_}"

cat > /etc/nginx/sites-available/diet-engine << EOF
server {
    listen 80;
    server_name $SERVER_NAME;

    # 安全头
    add_header X-Frame-Options "SAMEORIGIN" always;
    add_header X-Content-Type-Options "nosniff" always;
    add_header X-XSS-Protection "1; mode=block" always;

    # 请求体大小限制
    client_max_body_size 1m;

    # 速率限制
    limit_req_zone \$binary_remote_addr zone=api:10m rate=10r/s;

    # 静态文件
    location / {
        proxy_pass http://127.0.0.1:$APP_PORT;
        proxy_http_version 1.1;
        proxy_set_header Upgrade \$http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
        proxy_cache_bypass \$http_upgrade;
    }

    # API 限流
    location /api/ {
        limit_req zone=api burst=20 nodelay;
        proxy_pass http://127.0.0.1:$APP_PORT;
        proxy_http_version 1.1;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
    }
}
EOF

ln -sf /etc/nginx/sites-available/diet-engine /etc/nginx/sites-enabled/
rm -f /etc/nginx/sites-enabled/default
nginx -t && systemctl restart nginx

# ===== 配置防火墙 =====
echo "配置防火墙规则..."
if command -v ufw &> /dev/null; then
  ufw allow 22/tcp    # SSH
  ufw allow 80/tcp    # HTTP
  ufw allow 443/tcp   # HTTPS
  ufw --force enable
  ufw status verbose
fi

# ===== 完成 =====
echo ""
echo "=========================================="
echo "  部署完成！"
echo "=========================================="
echo ""
echo "  应用状态: pm2 status"
echo "  应用日志: pm2 logs diet-engine"
echo "  Nginx状态: systemctl status nginx"
echo ""
echo "  请修改 /opt/diet-engine/.env 中的 DEEPSEEK_API_KEY"
echo "  修改后重启: pm2 restart diet-engine"
echo ""
echo "  访问地址: http://$(curl -s ifconfig.me)"
echo "=========================================="
