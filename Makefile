# ==============================================================================
# Vector Asset Studio — Pure Frontend Build & Lucky / Pages Deployment Makefile
# ==============================================================================
# 用法速览:
#   make lucky                                    -> 一键打出适合挂在 Lucky 静态文件服务的目录 (./lucky-www) 及压缩包
#   make lucky LUCKY_DIR=/opt/lucky/www/vector    -> 直接把静态产物输出到你本机/挂载盘的 Lucky 目录
#   make sync-lucky REMOTE=root@nas:/opt/lucky/www/vector -> 编译并通过 rsync/ssh 一键推到远端 Lucky 目录
#   make single                                   -> 仅生成零依赖单文件离线版 (素材生成器.html)
#   make dev                                      -> 启动本地热更新开发服
# ==============================================================================

SHELL := /bin/bash

# Lucky 静态站点输出目录（可通过命令行覆盖: make lucky LUCKY_DIR=/path/to/lucky/www）
LUCKY_DIR ?= ./lucky-www
LUCKY_TAR ?= vector-studio-lucky.tar.gz
PORT      ?= 4173
REMOTE    ?=

.PHONY: help install dev build single lucky sync-lucky preview clean

help:
	@echo ""
	@echo "Vector Asset Studio 构建与部署指令:"
	@echo "  make lucky        一键编译 Lucky「静态文件服务」专用站点目录 ($(LUCKY_DIR)) + 离线单文件 + $(LUCKY_TAR)"
	@echo "  make lucky LUCKY_DIR=/your/lucky/path   直接编译并覆盖写入指定的本地/Docker挂载 Lucky 目录"
	@echo "  make sync-lucky REMOTE=user@host:/path  编译并通过 SSH/rsync 一键同步到远端 NAS/服务器 Lucky 目录"
	@echo "  make single       编译零外部依赖的单文件离线版 (./素材生成器.html)"
	@echo "  make build        标准 Vite 生产构建 (./dist)"
	@echo "  make dev          启动本地开发服务器 (默认 5173)"
	@echo "  make preview      在本地预览打包后的静态站点 (默认端口 $(PORT))"
	@echo "  make clean        清理构建缓存与产物"
	@echo ""

install:
	@if [ -f package-lock.json ]; then npm ci; else npm install; fi

dev:
	npm run dev

build:
	npm run build

single:
	npm run build:single

# 专为 Lucky (gdy666/lucky) Web服务 -> 子规则 ->「静态文件服务」打造的产物目录
lucky:
	@echo "==> [1/4] 检查依赖..."
	@if [ ! -d node_modules ]; then $(MAKE) install; fi
	@echo "==> [2/4] 编译纯前端静态站点 (相对路径 './'，同时兼容根域名与二级子目录挂载)..."
	npm run build
	@echo "==> [3/4] 编译零依赖单文件备用版 (standalone.html)..."
	npm run build:single
	@echo "==> [4/4] 组装 Lucky 静态服务目录 -> $(LUCKY_DIR)"
	rm -rf "$(LUCKY_DIR)"
	mkdir -p "$(LUCKY_DIR)"
	cp -R dist/* "$(LUCKY_DIR)/"
	cp dist/index.html "$(LUCKY_DIR)/404.html"
	cp "素材生成器.html" "$(LUCKY_DIR)/standalone.html"
	touch "$(LUCKY_DIR)/.nojekyll"
	find "$(LUCKY_DIR)" -type f \( -name "*.html" -o -name "*.js" -o -name "*.css" -o -name "*.svg" \) -exec gzip -9 -k -f {} \;
	tar -czf "$(LUCKY_TAR)" -C "$(LUCKY_DIR)" .
	@echo ""
	@echo "✓ Lucky 静态站点已就绪!"
	@echo "  - 静态目录: $(LUCKY_DIR)  (在 Lucky -> Web服务 -> 子规则 -> 选择「静态文件服务」指向该目录即可)"
	@echo "  - 离线单页: $(LUCKY_DIR)/standalone.html"
	@echo "  - 迁移压缩包: ./$(LUCKY_TAR) (若 Lucky 在远端飞牛/群晖/Unraid/软路由 Docker，上传解压即可)"
	@echo ""

# 一键编译并推送至远端 NAS / 软路由 / VPS 的 Lucky 目录
sync-lucky: lucky
	@if [ -z "$(REMOTE)" ]; then \
		echo "请指定 REMOTE 参数，例如: make sync-lucky REMOTE=root@192.168.1.2:/opt/lucky/www/vector"; \
		exit 1; \
	fi
	@echo "==> 正在同步 $(LUCKY_DIR)/ -> $(REMOTE)/ ..."
	rsync -avz --delete "$(LUCKY_DIR)/" "$(REMOTE)/"
	@echo "✓ 已同步至远端 Lucky 静态目录: $(REMOTE)"

preview:
	npx vite preview --port $(PORT) --host

clean:
	rm -rf dist "$(LUCKY_DIR)" "$(LUCKY_TAR)" tsconfig.tsbuildinfo
	@echo "✓ 已清理构建产物"
