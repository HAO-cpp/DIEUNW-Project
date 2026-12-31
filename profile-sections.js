(() => {
	const API_BASE = "https://dieunw.onrender.com";

	const FRAME_CATALOG = [
		{ id: "none", name: "Mặc định", cost: 0 },
		{ id: "study-warrior", name: "Chiến binh Tự học", cost: 50 },
		{ id: "night-owl", name: "Cú đêm NQD", cost: 80 },
		{ id: "exam-season", name: "Mùa thi rực lửa", cost: 100 },
		{ id: "nqd-anniversary", name: "Kỷ niệm NQD", cost: 150 }
	];

	const state = {
		targetUserId: null,
		viewerUser: null,
		profileData: null,
		isSelf: false,
		storiesList: [],
		storyIndex: 0,
		viewerMode: "story", // "story" | "highlight"
		activeHighlightId: null,
		activeEndorseTag: null,
		editingStudySetId: null,
		modTab: "posts",
		modWorkspaceData: null,
		draftSiteBg: { mode: "default", value: "" }
	};

	const storyAudio = new Audio();
	const noteAudio = new Audio();
	let noteMusicWidget = null;
	let storyMusicWidget = null;
	let highlightMusicWidget = null;

	function resolveMedia(url) {
		return window.dieunwResolveMedia ? window.dieunwResolveMedia(url) : String(url || "");
	}

	function getAuthHeaders(extra = {}) {
		const token = localStorage.getItem("session_token");
		return {
			...(token ? { Authorization: `Bearer ${token}` } : {}),
			...extra
		};
	}

	async function api(path, options = {}) {
		const isForm = options.body instanceof FormData;
		const headers = isForm ? getAuthHeaders(options.headers || {}) : getAuthHeaders({
			...(options.body ? { "Content-Type": "application/json" } : {}),
			...(options.headers || {})
		});
		const response = await fetch(`${API_BASE}${path}`, {
			credentials: "include",
			...options,
			headers
		});
		const data = await response.json().catch(() => ({}));
		if (!response.ok) throw new Error(data.error || "Yêu cầu không thành công.");
		return data;
	}

	function uploadApi(path, body, isJson, onProgress) {
		const headers = isJson ? { "Content-Type": "application/json" } : {};
		if (window.dieunwUploadWithProgress) {
			return window.dieunwUploadWithProgress(
				`${API_BASE}${path}`,
				{
					method: "POST",
					credentials: "include",
					headers,
					body: isJson ? JSON.stringify(body) : body
				},
				onProgress
			);
		}
		return api(path, {
			method: "POST",
			body: isJson ? JSON.stringify(body) : body
		});
	}

	function escapeHtml(value) {
		return String(value ?? "").replace(/[&<>"']/g, ch => ({
			"&": "&amp;",
			"<": "&lt;",
			">": "&gt;",
			'"': "&quot;",
			"'": "&#39;"
		})[ch]);
	}

	function makeEl(tag, className, text) {
		const el = document.createElement(tag);
		if (className) el.className = className;
		if (text !== undefined) el.textContent = text;
		return el;
	}

	async function toOptimizedImage(file, maxWidth = 1080) {
		if (!file) return "";
		if (window.dieunwCompressImage) {
			return window.dieunwCompressImage(file, maxWidth, 0.84);
		}
		return new Promise((resolve, reject) => {
			const reader = new FileReader();
			reader.onload = () => resolve(String(reader.result || ""));
			reader.onerror = () => reject(new Error("Không đọc được tệp ảnh."));
			reader.readAsDataURL(file);
		});
	}

	function stopStoryAudio() {
		try {
			storyAudio.pause();
			storyAudio.currentTime = 0;
			storyAudio.src = "";
		} catch {}
	}

	function openModal(id) {
		const el = document.getElementById(id);
		if (el) el.hidden = false;
	}

	function closeModal(id) {
		const el = document.getElementById(id);
		if (el) el.hidden = true;
		if (id === "story-viewer-overlay") stopStoryAudio();
	}

	document.addEventListener("click", event => {
		const closeBtn = event.target.closest("[data-close-modal]");
		if (closeBtn) {
			closeModal(closeBtn.getAttribute("data-close-modal"));
			return;
		}
		if (event.target.classList.contains("report-modal-overlay") || event.target.classList.contains("story-viewer-overlay")) {
			if (event.target.id === "story-viewer-overlay") stopStoryAudio();
			event.target.hidden = true;
		}
	});

	// =========================================================
	// PURE-JS QR CODE ENCODER & 3X HIGH-RES E-CARD PNG EXPORTER
	// =========================================================
	function drawQrToCanvas(canvas, text) {
		if (!canvas || !text) return;
		const ctx = canvas.getContext("2d");
		ctx.imageSmoothingEnabled = false;
		const size = canvas.width;
		ctx.fillStyle = "#ffffff";
		ctx.fillRect(0, 0, size, size);

		const matrix = buildQrMatrix(text);
		const dim = matrix.length;
		const quiet = 2;
		const cell = Math.max(1, Math.floor(size / (dim + quiet * 2)));
		const offset = Math.floor((size - cell * dim) / 2);

		ctx.fillStyle = "#0b1926";
		for (let r = 0; r < dim; r++) {
			for (let c = 0; c < dim; c++) {
				if (matrix[r][c]) {
					ctx.fillRect(offset + c * cell, offset + r * cell, cell, cell);
				}
			}
		}
	}

	function buildQrMatrix(text) {
		const bytes = Array.from(new TextEncoder().encode(text));
		const caps = [0, 17, 32, 53, 78, 106, 134];
		const eccPerBlock = [0, 7, 10, 15, 20, 26, 18];
		const totalCodewords = [0, 26, 44, 70, 100, 134, 172];
		let ver = 1;
		while (ver < 6 && bytes.length > caps[ver]) ver++;
		const dim = 17 + ver * 4;
		const mat = Array.from({ length: dim }, () => Array(dim).fill(null));
		const isFunc = Array.from({ length: dim }, () => Array(dim).fill(false));

		function setMod(r, c, val, fn = true) {
			if (r >= 0 && r < dim && c >= 0 && c < dim) {
				mat[r][c] = val ? 1 : 0;
				if (fn) isFunc[r][c] = true;
			}
		}

		function drawFinder(top, left) {
			for (let r = -1; r <= 7; r++) {
				for (let c = -1; c <= 7; c++) {
					const rr = top + r, cc = left + c;
					if (rr < 0 || rr >= dim || cc < 0 || cc >= dim) continue;
					const inOuter = r >= 0 && r <= 6 && c >= 0 && c <= 6;
					const onBorder = r === 0 || r === 6 || c === 0 || c === 6;
					const inCenter = r >= 2 && r <= 4 && c >= 2 && c <= 4;
					setMod(rr, cc, inOuter && (onBorder || inCenter), true);
				}
			}
		}
		drawFinder(0, 0);
		drawFinder(0, dim - 7);
		drawFinder(dim - 7, 0);

		if (ver >= 2) {
			const alignPos = dim - 7;
			for (let r = -2; r <= 2; r++) {
				for (let c = -2; c <= 2; c++) {
					const onB = Math.abs(r) === 2 || Math.abs(c) === 2 || (r === 0 && c === 0);
					setMod(alignPos + r, alignPos + c, onB, true);
				}
			}
		}

		for (let i = 8; i < dim - 8; i++) {
			setMod(6, i, i % 2 === 0, true);
			setMod(i, 6, i % 2 === 0, true);
		}
		setMod(dim - 8, 8, 1, true);

		for (let i = 0; i < 9; i++) {
			if (i !== 6) {
				isFunc[8][i] = true;
				isFunc[i][8] = true;
			}
		}
		for (let i = dim - 8; i < dim; i++) {
			isFunc[8][i] = true;
			isFunc[i][8] = true;
		}

		const bits = [];
		const pushBits = (val, len) => {
			for (let i = len - 1; i >= 0; i--) bits.push((val >> i) & 1);
		};
		pushBits(0b0100, 4);
		pushBits(bytes.length, 8);
		bytes.forEach(b => pushBits(b, 8));
		const dataCwCount = totalCodewords[ver] - eccPerBlock[ver] * (ver === 6 ? 2 : 1);
		for (let i = 0; i < 4 && bits.length < dataCwCount * 8; i++) bits.push(0);
		while (bits.length % 8 !== 0) bits.push(0);
		const padBytes = [0xec, 0x11];
		let pIdx = 0;
		while (bits.length < dataCwCount * 8) {
			pushBits(padBytes[pIdx % 2], 8);
			pIdx++;
		}

		const dataCw = [];
		for (let i = 0; i < bits.length; i += 8) {
			let v = 0;
			for (let b = 0; b < 8; b++) v = (v << 1) | bits[i + b];
			dataCw.push(v);
		}

		const gfExp = new Array(512);
		const gfLog = new Array(256).fill(0);
		let x = 1;
		for (let i = 0; i < 255; i++) {
			gfExp[i] = x;
			gfLog[x] = i;
			x <<= 1;
			if (x & 0x100) x ^= 0x11d;
		}
		for (let i = 255; i < 512; i++) gfExp[i] = gfExp[i - 255];
		const gfMul = (a, b) => (a === 0 || b === 0) ? 0 : gfExp[gfLog[a] + gfLog[b]];

		function computeEcc(block, eccLen) {
			let gen = [1];
			for (let i = 0; i < eccLen; i++) {
				const factor = [1, gfExp[i]];
				const next = new Array(gen.length + 1).fill(0);
				for (let j = 0; j < gen.length; j++) {
					next[j] ^= gfMul(gen[j], factor[0]);
					next[j + 1] ^= gfMul(gen[j], factor[1]);
				}
				gen = next;
			}
			const res = [...block, ...new Array(eccLen).fill(0)];
			for (let i = 0; i < block.length; i++) {
				const coef = res[i];
				if (coef !== 0) {
					for (let j = 0; j < gen.length; j++) res[i + j] ^= gfMul(gen[j], coef);
				}
			}
			return res.slice(block.length);
		}

		let finalStream = [];
		if (ver === 6) {
			const half = dataCw.length / 2;
			const b1 = dataCw.slice(0, half);
			const b2 = dataCw.slice(half);
			const e1 = computeEcc(b1, 18);
			const e2 = computeEcc(b2, 18);
			for (let i = 0; i < half; i++) finalStream.push(b1[i], b2[i]);
			for (let i = 0; i < 18; i++) finalStream.push(e1[i], e2[i]);
		} else {
			const e = computeEcc(dataCw, eccPerBlock[ver]);
			finalStream = [...dataCw, ...e];
		}

		const outBits = [];
		finalStream.forEach(cw => {
			for (let i = 7; i >= 0; i--) outBits.push((cw >> i) & 1);
		});

		let bitIdx = 0;
		let up = true;
		for (let right = dim - 1; right >= 1; right -= 2) {
			if (right === 6) right = 5;
			for (let vert = 0; vert < dim; vert++) {
				const r = up ? dim - 1 - vert : vert;
				for (let lr = 0; lr < 2; lr++) {
					const c = right - lr;
					if (!isFunc[r][c]) {
						let bit = bitIdx < outBits.length ? outBits[bitIdx++] : 0;
						if ((r + c) % 2 === 0) bit ^= 1;
						mat[r][c] = bit;
					}
				}
			}
			up = !up;
		}

		const fmt = 0b111011111000100;
		for (let i = 0; i < 15; i++) {
			const bit = (fmt >> i) & 1;
			if (i < 6) mat[i][8] = bit;
			else if (i < 8) mat[i + 1][8] = bit;
			else mat[dim - 15 + i][8] = bit;

			if (i < 8) mat[8][dim - 1 - i] = bit;
			else if (i < 9) mat[8][15 - i] = bit;
			else mat[8][14 - i] = bit;
		}
		return mat;
	}

	function drawRoundedRectPath(ctx, x, y, w, h, r) {
		const radius = Math.min(r, w / 2, h / 2);
		ctx.beginPath();
		ctx.moveTo(x + radius, y);
		ctx.arcTo(x + w, y, x + w, y + h, radius);
		ctx.arcTo(x + w, y + h, x, y + h, radius);
		ctx.arcTo(x, y + h, x, y, radius);
		ctx.arcTo(x, y, x + w, y, radius);
		ctx.closePath();
	}

	function loadCorsImage(src) {
		return new Promise(resolve => {
			if (!src) { resolve(null); return; }
			const img = new Image();
			if (!src.startsWith("data:") && !src.startsWith("./")) img.crossOrigin = "anonymous";
			img.onload = () => resolve(img);
			img.onerror = () => resolve(null);
			img.src = src;
		});
	}

	async function exportHighResEcardPng(user, profileUrl) {
		const W = 2280;
		const H = 1290;
		const canvas = document.createElement("canvas");
		canvas.width = W;
		canvas.height = H;
		const ctx = canvas.getContext("2d");

		const ec = user.ecardConfig || {};
		const bg1 = ec.bg1 || "#0f6c5c";
		const bg2 = ec.bg2 || "#122b49";

		// Nền thẻ gradient sắc nét 3x
		drawRoundedRectPath(ctx, 0, 0, W, H, 84);
		ctx.clip();

		const grad = ctx.createLinearGradient(0, 0, W, H);
		grad.addColorStop(0, bg1);
		grad.addColorStop(1, bg2);
		ctx.fillStyle = grad;
		ctx.fillRect(0, 0, W, H);

		// Ánh sáng trang trí tinh tế
		const glow = ctx.createRadialGradient(W * 0.2, H * 0.15, 60, W * 0.2, H * 0.15, 920);
		glow.addColorStop(0, "rgba(255,255,255,0.16)");
		glow.addColorStop(1, "rgba(255,255,255,0)");
		ctx.fillStyle = glow;
		ctx.fillRect(0, 0, W, H);

		ctx.strokeStyle = "rgba(255,255,255,0.22)";
		ctx.lineWidth = 6;
		drawRoundedRectPath(ctx, 18, 18, W - 36, H - 36, 72);
		ctx.stroke();

		// Header
		ctx.fillStyle = "#ffffff";
		ctx.font = "800 44px Arial, sans-serif";
		ctx.fillText("DIEUNW · E-STUDENT CARD", 120, 175);

		// Badge niên khóa bên phải
		const cohortText = String(user.cohort || "NQD").slice(0, 22);
		ctx.font = "800 38px Arial, sans-serif";
		const badgeW = Math.max(210, ctx.measureText(cohortText).width + 90);
		const badgeX = W - 120 - badgeW;
		drawRoundedRectPath(ctx, badgeX, 114, badgeW, 88, 44);
		ctx.fillStyle = "rgba(255,255,255,0.16)";
		ctx.fill();
		ctx.strokeStyle = "rgba(255,255,255,0.35)";
		ctx.lineWidth = 4;
		ctx.stroke();
		ctx.fillStyle = "#ffffff";
		ctx.textAlign = "center";
		ctx.fillText(cohortText, badgeX + badgeW / 2, 172);
		ctx.textAlign = "left";

		// Avatar tròn siêu nét
		const avatarImg = await loadCorsImage(resolveMedia(user.avatar) || "./DIEU.avif");
		const avX = 120;
		const avY = 330;
		const avR = 135;
		ctx.save();
		ctx.beginPath();
		ctx.arc(avX + avR, avY + avR, avR, 0, Math.PI * 2);
		ctx.closePath();
		ctx.clip();
		if (avatarImg) {
			ctx.drawImage(avatarImg, avX, avY, avR * 2, avR * 2);
		} else {
			ctx.fillStyle = "#ffffff";
			ctx.fillRect(avX, avY, avR * 2, avR * 2);
		}
		ctx.restore();
		ctx.strokeStyle = "#ffffff";
		ctx.lineWidth = 10;
		ctx.beginPath();
		ctx.arc(avX + avR, avY + avR, avR + 3, 0, Math.PI * 2);
		ctx.stroke();

		// Thông tin học sinh
		ctx.fillStyle = "#ffffff";
		ctx.font = "800 84px Arial, sans-serif";
		ctx.fillText(String(user.name || "Học sinh NQD").slice(0, 28), 120, 740);

		ctx.fillStyle = "rgba(255,255,255,0.92)";
		ctx.font = "600 52px Arial, sans-serif";
		ctx.fillText(user.studentClass ? `Lớp ${user.studentClass}` : "Học sinh trường NQD", 120, 835);

		ctx.fillStyle = "rgba(255,255,255,0.82)";
		ctx.font = "500 40px Arial, sans-serif";
		ctx.fillText(String(user.email || ""), 120, 915);

		if (ec.tagline) {
			ctx.fillStyle = "rgba(255,255,255,0.78)";
			ctx.font = "italic 36px Arial, sans-serif";
			ctx.fillText(`“${String(ec.tagline).slice(0, 56)}”`, 120, 1020);
		}

		// Hộp trắng chứa QR bên phải (căn chỉnh không bao giờ lồi)
		const qrBoxSize = 620;
		const qrBoxX = W - 120 - qrBoxSize;
		const qrBoxY = 390;
		drawRoundedRectPath(ctx, qrBoxX, qrBoxY, qrBoxSize, qrBoxSize, 56);
		ctx.fillStyle = "#ffffff";
		ctx.fill();

		// Vẽ mã QR pixel-crisp trực tiếp ở độ phân giải 3x
		const qrCanvas = document.createElement("canvas");
		qrCanvas.width = 540;
		qrCanvas.height = 540;
		drawQrToCanvas(qrCanvas, profileUrl);
		ctx.imageSmoothingEnabled = false;
		ctx.drawImage(qrCanvas, qrBoxX + 40, qrBoxY + 40, 540, 540);
		ctx.imageSmoothingEnabled = true;

		const link = document.createElement("a");
		link.download = `the-hoc-sinh-${(user.name || "dieunw").replace(/\s+/g, "-").toLowerCase()}-3x.png`;
		link.href = canvas.toDataURL("image/png", 1.0);
		link.click();
	}

	// =========================================================
	// PROFILE HYDRATION (THEME, FRAMES, TIKTOK, METRICS, CLUBS)
	// =========================================================
	function applyThemeAndFrames(user, isOwner) {
		if (!user) return;
		document.documentElement.style.setProperty("--profile-grad-1", user.themePrimary || "#1769aa");
		document.documentElement.style.setProperty("--profile-grad-2", user.themeSecondary || "#2298f8");

		const ring = document.getElementById("profile-avatar-ring");
		if (ring) {
			ring.className = `avatar-ring-wrap frame-${user.activeAvatarFrame || "none"}`;
			if (user.hasActiveStory) ring.classList.add("has-active-story");
		}

		const statusDot = document.getElementById("profile-avatar-status-dot");
		if (statusDot) {
			statusDot.dataset.status = user.presenceStatus || "offline";
			const labelMap = {
				online: "Đang trực tuyến",
				studying: "Đang trong Phòng tự học",
				offline: "Ngoại tuyến"
			};
			statusDot.title = labelMap[statusDot.dataset.status] || "Ngoại tuyến";
		}

		const cohortEl = document.getElementById("user-display-cohort");
		if (cohortEl) {
			if (user.cohort) {
				cohortEl.textContent = user.cohort;
				cohortEl.hidden = false;
			} else {
				cohortEl.hidden = true;
			}
		}

		const socialWrap = document.getElementById("profile-social-links");
		if (socialWrap) {
			socialWrap.replaceChildren();
			const socials = [
				{ key: "socialFacebook", label: "Facebook", cls: "" },
				{ key: "socialInstagram", label: "Instagram", cls: "" },
				{ key: "socialGithub", label: "GitHub", cls: "" },
				{ key: "socialTiktok", label: "♪ TikTok", cls: "social-chip-tiktok" }
			];
			socials.forEach(s => {
				if (user[s.key]) {
					const a = makeEl("a", `social-link-btn ${s.cls}`.trim(), s.label);
					a.href = user[s.key];
					a.target = "_blank";
					a.rel = "noopener noreferrer";
					socialWrap.append(a);
				}
			});
		}

		const hoursEl = document.getElementById("metric-weekly-hours");
		const streakEl = document.getElementById("metric-study-streak");
		const setStatsEl = document.getElementById("metric-studyset-stats");
		const scheduleEl = document.getElementById("metric-study-schedule");
		const statSetsEl = document.getElementById("stat-study-sets");

		if (hoursEl) hoursEl.textContent = `${Number(user.weeklyStudyHours || 0)} giờ`;
		if (streakEl) streakEl.textContent = `${Number(user.studyStreakDays || 0)} ngày`;
		if (setStatsEl) setStatsEl.textContent = `Đã tạo ${user.studySetCount || 0} bộ • ${user.studySetPlays || 0} lượt học từ bạn bè`;
		if (statSetsEl) statSetsEl.textContent = String(user.studySetCount || 0);
		if (scheduleEl) {
			if (user.studySchedule) {
				scheduleEl.textContent = `Giờ học thường online: ${user.studySchedule}`;
				scheduleEl.hidden = false;
			} else {
				scheduleEl.hidden = true;
			}
		}

		const clubsWrap = document.getElementById("profile-joined-clubs");
		if (clubsWrap) {
			clubsWrap.replaceChildren();
			const clubs = user.memberClubs || [];
			if (!clubs.length) {
				clubsWrap.append(makeEl("p", "profile-extra-empty", "Chưa tham gia CLB nào."));
			} else {
				clubs.forEach(c => {
					const link = makeEl("a", "club-mini-chip");
					link.href = `./profile.html?clubId=${encodeURIComponent(c.id)}`;
					if (c.logo) {
						const img = makeEl("img");
						img.src = resolveMedia(c.logo);
						img.alt = c.name;
						link.append(img);
					} else {
						link.append(makeEl("span", "club-mini-monogram", (c.name || "C")[0].toUpperCase()));
					}
					link.append(makeEl("span", "", c.name));
					clubsWrap.append(link);
				});
			}
		}

		const ownerControls = [
			"btn-toggle-study-tag-form",
			"btn-open-note-modal",
			"profile-quick-media-actions",
			"btn-open-highlight-modal",
			"btn-open-showcase-modal",
			"btn-open-studyset-builder",
			"btn-toggle-achievement-form",
			"btn-toggle-interest-form",
			"btn-toggle-album-form",
			"posts-subfilter-pills",
			"btn-dieunw-plus"
		];
		ownerControls.forEach(id => {
			const el = document.getElementById(id);
			if (el) el.hidden = !isOwner;
		});

		if (isOwner && window.dieunwApplySiteBg) {
			window.dieunwApplySiteBg(user.siteBg);
		}
	}

	// =========================================================
	// 24H NOTE (KÈM NHẠC), FEATURED HIGHLIGHTS, MOMENT 24H, STORY
	// =========================================================
	function renderNote(user) {
		const display = document.getElementById("profile-note-display");
		const textEl = document.getElementById("profile-note-text");
		const musicBtn = document.getElementById("profile-note-music-btn");
		if (!display || !textEl) return;

		const validTime = !user?.noteExpiresAt || new Date(user.noteExpiresAt).getTime() > Date.now();
		const hasNote = Boolean(validTime && (user?.noteText || user?.noteMusicUrl));
		if (!hasNote) {
			display.hidden = true;
			if (musicBtn) musicBtn.hidden = true;
			noteAudio.pause();
			return;
		}

		textEl.textContent = user.noteText || "Đang nghe nhạc ♪";
		display.hidden = false;

		if (musicBtn) {
			if (user.noteMusicUrl) {
				musicBtn.hidden = false;
				const label = user.noteMusicTitle || "Nghe nhạc trạng thái";
				musicBtn.textContent = `🎵 ${label}`;
				const resolved = resolveMedia(user.noteMusicUrl);
				musicBtn.onclick = e => {
					e.stopPropagation();
					if (noteAudio.src === resolved && !noteAudio.paused) {
						noteAudio.pause();
						musicBtn.textContent = `🎵 ${label}`;
					} else {
						window.dieunwPauseGlobalMusic?.();
						noteAudio.src = resolved;
						noteAudio.play().then(() => {
							musicBtn.textContent = `⏸ ${label}`;
						}).catch(() => {});
					}
				};
				noteAudio.onended = () => {
					musicBtn.textContent = `🎵 ${label}`;
				};
			} else {
				musicBtn.hidden = true;
			}
		}
	}

	function renderHighlights(highlights, isOwner) {
		const sec = document.getElementById("profile-highlights-section");
		const shelf = document.getElementById("profile-highlights-shelf");
		if (!sec || !shelf) return;

		if (!highlights.length && !isOwner) {
			sec.hidden = true;
			return;
		}
		sec.hidden = false;
		shelf.replaceChildren();

		if (isOwner) {
			const addBtn = makeEl("button", "highlight-bubble");
			addBtn.type = "button";
			addBtn.innerHTML = `<span class="highlight-ring"><span class="highlight-ring-add">+</span></span><span class="highlight-title">Tạo mới</span>`;
			addBtn.onclick = () => {
				if (!highlightMusicWidget && window.dieunwCreateMusicAttachmentWidget) {
					highlightMusicWidget = window.dieunwCreateMusicAttachmentWidget(document.getElementById("highlight-music-picker"));
				}
				openModal("highlight-modal-overlay");
			};
			shelf.append(addBtn);
		}

		if (!highlights.length) {
			shelf.append(makeEl("p", "profile-extra-empty", "Chưa có Tin nổi bật nào."));
			return;
		}

		highlights.forEach(hl => {
			const btn = makeEl("button", "highlight-bubble");
			btn.type = "button";
			const firstImg = resolveMedia(hl.coverImage || hl.items?.[0]?.mediaUrl || "./DIEU.avif");
			btn.innerHTML = `
				<span class="highlight-ring"><img src="${escapeHtml(firstImg)}" alt=""></span>
				<span class="highlight-title"></span>
			`;
			btn.querySelector(".highlight-title").textContent = hl.title || "Tin nổi bật";
			btn.onclick = () => openHighlightViewer(hl);
			shelf.append(btn);
		});
	}

	function openHighlightViewer(highlight) {
		const items = Array.isArray(highlight?.items) ? highlight.items : [];
		if (!items.length) {
			alert("Bộ sưu tập Tin nổi bật này chưa có ảnh/video.");
			return;
		}
		state.viewerMode = "highlight";
		state.activeHighlightId = highlight.id;
		const ownerUser = state.profileData?.user;
		state.storiesList = items.map(it => ({
			id: highlight.id,
			userId: highlight.userId,
			userName: ownerUser?.name || "Học sinh NQD",
			userAvatar: ownerUser?.avatar || "./DIEU.avif",
			mediaUrl: it.mediaUrl,
			mediaType: it.mediaType || "image",
			caption: it.caption || highlight.title,
			musicUrl: it.musicUrl || "",
			musicTitle: it.musicTitle || "",
			viewCount: 0,
			expiresAt: null,
			createdAt: highlight.createdAt
		}));
		state.storyIndex = 0;
		renderCurrentStory();
		openModal("story-viewer-overlay");
	}

	function renderMoment(moment, isOwner) {
		const section = document.getElementById("profile-moment-section");
		if (!section) return;
		if (!moment) {
			section.hidden = true;
			section.replaceChildren();
			return;
		}
		section.hidden = false;
		section.replaceChildren();

		const media = makeEl("div", "moment-media");
		const img = makeEl("img");
		img.src = resolveMedia(moment.image);
		img.alt = moment.caption || "Khoảnh khắc 24h";
		media.append(img);
		if (moment.caption) {
			media.append(makeEl("div", "moment-caption-overlay", moment.caption));
		}

		const footer = makeEl("div", "moment-footer");
		const reactBar = makeEl("div", "moment-reactions-bar");
		const emojis = ["❤️", "🔥", "👏", "😂", "🎯"];
		const reactions = moment.reactions || [];
		const myId = state.viewerUser?.id;

		emojis.forEach(emoji => {
			const matching = reactions.filter(r => r.emoji === emoji);
			const active = myId && matching.some(r => String(r.userId) === String(myId));
			const btn = makeEl("button", `moment-react-btn${active ? " active" : ""}`, `${emoji} ${matching.length || ""}`.trim());
			btn.type = "button";
			btn.addEventListener("click", async () => {
				try {
					await api(`/api/moments/${encodeURIComponent(moment.id)}/react`, {
						method: "POST",
						body: JSON.stringify({ emoji })
					});
					await loadFullProfile();
				} catch (err) {
					alert(err.message);
				}
			});
			reactBar.append(btn);
		});

		footer.append(reactBar);

		const reactorsSummary = reactions.length
			? reactions.slice(0, 6).map(r => `${r.name || r.userName || "Bạn"} ${r.emoji}`).join(", ") + (reactions.length > 6 ? ` +${reactions.length - 6}` : "")
			: "Chưa có tương tác";
		const rightMeta = makeEl("div", "");
		rightMeta.style.cssText = "display:flex; align-items:center; gap:8px; flex-wrap:wrap;";
		rightMeta.append(makeEl("span", "profile-extra-hint", reactorsSummary));

		if (isOwner) {
			const delBtn = makeEl("button", "profile-extra-delete", "Xóa Moment");
			delBtn.type = "button";
			delBtn.addEventListener("click", async () => {
				const ok = await window.dieunwConfirm("Xóa Khoảnh khắc 24h này?", { danger: true });
				if (!ok) return;
				await api(`/api/profile/moments/${encodeURIComponent(moment.id)}`, { method: "DELETE" });
				await loadFullProfile();
			});
			rightMeta.append(delBtn);
		}
		footer.append(rightMeta);
		section.append(media, footer);
	}

	function openStoryViewer(stories, startIdx = 0) {
		if (!stories || !stories.length) return;
		state.viewerMode = "story";
		state.activeHighlightId = null;
		state.storiesList = stories;
		state.storyIndex = Math.max(0, Math.min(startIdx, stories.length - 1));
		renderCurrentStory();
		openModal("story-viewer-overlay");
	}

	function renderCurrentStory() {
		stopStoryAudio();
		const stories = state.storiesList;
		const story = stories[state.storyIndex];
		if (!story) {
			closeModal("story-viewer-overlay");
			return;
		}
		const track = document.getElementById("story-progress-track");
		track.replaceChildren(...stories.map((_, idx) => {
			const seg = makeEl("div", `story-progress-seg${idx < state.storyIndex ? " done" : idx === state.storyIndex ? " active" : ""}`);
			seg.append(makeEl("div", "story-progress-fill"));
			return seg;
		}));

		document.getElementById("story-viewer-avatar").src = resolveMedia(story.userAvatar) || "./DIEU.avif";
		document.getElementById("story-viewer-name").textContent = story.userName || "Học sinh NQD";
		document.getElementById("story-viewer-time").textContent = story.createdAt ? new Date(story.createdAt).toLocaleString("vi-VN") : "";
		document.getElementById("story-viewer-caption").textContent = story.caption || "";
		document.getElementById("story-viewer-views").textContent = state.viewerMode === "highlight"
			? `Tin nổi bật · ${state.storyIndex + 1}/${stories.length}`
			: `${story.viewCount || 0} lượt xem`;
		document.getElementById("story-viewer-expiry").textContent = story.expiresAt
			? `Hết hạn: ${new Date(story.expiresAt).toLocaleString("vi-VN")}`
			: "Lưu giữ vĩnh viễn";

		const musicPill = document.getElementById("story-viewer-music-pill");
		if (musicPill) {
			if (story.musicUrl) {
				musicPill.hidden = false;
				const label = story.musicTitle || "Nhạc nền";
				musicPill.textContent = `🎵 ${label}`;
				window.dieunwPauseGlobalMusic?.();
				storyAudio.src = resolveMedia(story.musicUrl);
				storyAudio.loop = true;
				storyAudio.play().catch(() => {});
				musicPill.onclick = () => {
					if (storyAudio.paused) {
						storyAudio.play().catch(() => {});
						musicPill.textContent = `🎵 ${label}`;
					} else {
						storyAudio.pause();
						musicPill.textContent = `🔇 ${label}`;
					}
				};
			} else {
				musicPill.hidden = true;
			}
		}

		const delBtn = document.getElementById("story-viewer-delete");
		const isOwner = state.viewerUser && (String(state.viewerUser.id) === String(story.userId) || state.viewerUser.isAdmin);
		delBtn.hidden = !isOwner;
		delBtn.textContent = state.viewerMode === "highlight" ? "Xóa Tin nổi bật" : "Xóa";
		delBtn.onclick = async () => {
			const ok = await window.dieunwConfirm(
				state.viewerMode === "highlight" ? "Xóa toàn bộ Tin nổi bật này?" : "Xóa Story này?",
				{ danger: true }
			);
			if (!ok) return;
			if (state.viewerMode === "highlight" && state.activeHighlightId) {
				await api(`/api/profile/highlights/${encodeURIComponent(state.activeHighlightId)}`, { method: "DELETE" });
			} else {
				await api(`/api/stories/${encodeURIComponent(story.id)}`, { method: "DELETE" });
			}
			closeModal("story-viewer-overlay");
			await loadFullProfile();
		};

		const stage = document.getElementById("story-media-stage");
		const prevBtn = document.getElementById("story-prev-btn");
		const nextBtn = document.getElementById("story-next-btn");
		stage.querySelectorAll("img, video").forEach(n => n.remove());

		const resolvedMedia = resolveMedia(story.mediaUrl);
		const isVideo = story.mediaType === "video" || /\.(mp4|webm|mov)(\?|$)/i.test(resolvedMedia);
		const mediaEl = document.createElement(isVideo ? "video" : "img");
		mediaEl.src = resolvedMedia;
		if (isVideo) {
			mediaEl.controls = true;
			mediaEl.autoplay = true;
			mediaEl.playsInline = true;
		} else {
			mediaEl.alt = story.caption || "Story NQD";
		}
		stage.insertBefore(mediaEl, prevBtn);

		prevBtn.hidden = state.storyIndex === 0;
		nextBtn.hidden = state.storyIndex >= stories.length - 1;

		if (state.viewerMode === "story") {
			api(`/api/stories/${encodeURIComponent(story.id)}/view`, { method: "POST" }).catch(() => {});
		}
	}

	document.getElementById("story-prev-btn")?.addEventListener("click", () => {
		if (state.storyIndex > 0) {
			state.storyIndex--;
			renderCurrentStory();
		}
	});
	document.getElementById("story-next-btn")?.addEventListener("click", () => {
		if (state.storyIndex < state.storiesList.length - 1) {
			state.storyIndex++;
			renderCurrentStory();
		}
	});
	document.getElementById("profile-avatar-ring")?.addEventListener("click", () => {
		const stories = state.profileData?.stories || [];
		if (stories.length) openStoryViewer(stories, 0);
	});
    // =========================================================
	// STUDY TAGS + FRIEND ENDORSEMENTS (SỬA ĐÚNG SCHEMA & RESET FORM)
	// =========================================================
	function renderStudyTags(tags, isOwner) {
		const strWrap = document.getElementById("study-tags-strength");
		const helpWrap = document.getElementById("study-tags-need-help");
		if (!strWrap || !helpWrap) return;
		strWrap.replaceChildren();
		helpWrap.replaceChildren();

		const getKind = t => t.kind || t.tagType || "strength";
		const getSubject = t => t.subject || t.subjectTag || "";

		const strengthTags = tags.filter(t => getKind(t) !== "need_help");
		const helpTags = tags.filter(t => getKind(t) === "need_help");

		const renderGroup = (list, container, emptyMsg) => {
			if (!list.length) {
				container.append(makeEl("p", "profile-extra-empty", emptyMsg));
				return;
			}
			list.forEach(tag => {
				const kind = getKind(tag);
				const subject = getSubject(tag);
				const chip = makeEl("div", `study-tag-chip ${kind === "need_help" ? "is-need-help" : "is-strength"}`);
				chip.append(makeEl("span", "", `#${subject}`));

				if (kind !== "need_help") {
					const endorsements = tag.endorsements || [];
					const count = tag.endorsementCount ?? endorsements.length;
					const endorsed = Boolean(
						tag.endorsedByMe ||
						(state.viewerUser && endorsements.some(e => String(e.endorserId || e.fromUserId) === String(state.viewerUser.id)))
					);
					const btn = makeEl("button", `btn-endorse-tag${endorsed ? " is-endorsed" : ""}`, `+1 (${count})`);
					btn.type = "button";
					btn.title = "Xem nhận xét & Xác nhận thế mạnh";
					btn.addEventListener("click", () => openEndorseModal(tag));
					chip.append(btn);
				}

				if (isOwner) {
					const del = makeEl("button", "admin-remove-btn", "×");
					del.type = "button";
					del.title = "Xóa thẻ";
					del.addEventListener("click", async () => {
						await api(`/api/profile/study-tags/${encodeURIComponent(tag.id)}`, { method: "DELETE" });
						await loadFullProfile();
					});
					chip.append(del);
				}
				container.append(chip);
			});
		};

		renderGroup(strengthTags, strWrap, "Chưa có thẻ môn thế mạnh.");
		renderGroup(helpTags, helpWrap, "Chưa có thẻ môn cần hỗ trợ.");
	}

	function openEndorseModal(tag) {
		state.activeEndorseTag = tag;
		document.getElementById("endorse-tag-label").textContent = `Thẻ môn: #${tag.subject || tag.subjectTag}`;
		const listEl = document.getElementById("endorse-existing-comments");
		listEl.replaceChildren();
		const comments = (tag.endorsements || []).filter(e => e.comment);
		if (!comments.length) {
			listEl.append(makeEl("p", "profile-extra-empty", "Chưa có nhận xét nào."));
		} else {
			comments.forEach(e => {
				listEl.append(makeEl("div", "", `• ${e.endorserName || e.fromUserName || "Bạn học"}: "${e.comment}"`));
			});
		}
		const canSubmit = state.viewerUser && !state.isSelf;
		document.getElementById("endorse-comment-input").hidden = !canSubmit;
		document.getElementById("btn-submit-endorse").hidden = !canSubmit;
		document.getElementById("endorse-status").textContent = canSubmit ? "" : "Chỉ bạn bè mới có thể bấm +1 Xác nhận cho bạn.";
		openModal("endorse-modal-overlay");
	}

	document.getElementById("btn-submit-endorse")?.addEventListener("click", async () => {
		if (!state.activeEndorseTag) return;
		const status = document.getElementById("endorse-status");
		const comment = document.getElementById("endorse-comment-input").value.trim();
		try {
			await api(`/api/study-tags/${encodeURIComponent(state.activeEndorseTag.id)}/endorse`, {
				method: "POST",
				body: JSON.stringify({ comment })
			});
			document.getElementById("endorse-comment-input").value = "";
			closeModal("endorse-modal-overlay");
			await loadFullProfile();
		} catch (err) {
			status.textContent = err.message;
		}
	});

	// =========================================================
	// PINNED SHOWCASE
	// =========================================================
	function renderShowcase(items, isOwner) {
		const sec = document.getElementById("profile-showcase-section");
		const grid = document.getElementById("profile-showcase-grid");
		if (!sec || !grid) return;
		if (!items.length && !isOwner) {
			sec.hidden = true;
			return;
		}
		sec.hidden = false;
		grid.replaceChildren();
		if (!items.length) {
			grid.append(makeEl("p", "profile-extra-empty", "Ghim tối đa 6 sản phẩm CLB, poster hoặc liên kết nổi bật."));
			return;
		}
		items.forEach(item => {
			const card = makeEl("article", "showcase-item-card");
			if (item.image) {
				const img = makeEl("img");
				img.src = resolveMedia(item.image);
				img.alt = item.title;
				img.loading = "lazy";
				card.append(img);
			}
			const body = makeEl("div", "showcase-item-body");
			body.append(makeEl("strong", "", item.title));
			if (item.description) body.append(makeEl("p", "profile-extra-hint", item.description));
			const row = makeEl("div", "");
			row.style.cssText = "display:flex; justify-content:space-between; align-items:center; gap:6px; margin-top:4px;";
			const href = item.link || item.url;
			if (href) {
				const a = makeEl("a", "study-set-btn primary", "Mở liên kết");
				a.href = href;
				a.target = "_blank";
				a.rel = "noopener noreferrer";
				a.style.textDecoration = "none";
				row.append(a);
			}
			if (isOwner) {
				const del = makeEl("button", "profile-extra-delete", "Gỡ");
				del.type = "button";
				del.addEventListener("click", async () => {
					await api(`/api/profile/showcase/${encodeURIComponent(item.id)}`, { method: "DELETE" });
					await loadFullProfile();
				});
				row.append(del);
			}
			body.append(row);
			card.append(body);
			grid.append(card);
		});
	}

	// =========================================================
	// STUDY SETS: BUILDER, 3D FLASHCARD + QUIZ CHALLENGE + TOP 3
	// =========================================================
	function addBuilderItemRow(data = {}) {
		const container = document.getElementById("studyset-items-builder");
		const setType = document.getElementById("studyset-type-select").value;
		const row = makeEl("div", "study-builder-item");

		const top = makeEl("div", "");
		top.style.cssText = "display:flex; justify-content:space-between; align-items:center;";
		top.append(makeEl("strong", "", setType === "quiz" ? "Câu hỏi Trắc nghiệm" : "Thẻ Flashcard"));
		const rem = makeEl("button", "admin-remove-btn", "×");
		rem.type = "button";
		rem.onclick = () => row.remove();
		top.append(rem);

		const front = makeEl("input", "sb-front");
		front.type = "text";
		front.placeholder = setType === "quiz" ? "Nội dung câu hỏi..." : "Mặt trước (Thuật ngữ / Câu hỏi)...";
		front.value = data.front || "";

		const colorWrap = makeEl("label", "");
		colorWrap.style.cssText = "display:inline-flex; align-items:center; gap:6px; font-size:11.5px; font-weight:700;";
		colorWrap.textContent = "Màu nhấn chữ: ";
		const colorInput = makeEl("input", "sb-color");
		colorInput.type = "color";
		colorInput.value = data.textColor || "#173853";
		colorInput.style.cssText = "width:30px; height:24px; padding:0; border:0;";
		colorWrap.append(colorInput);

		const imgInput = makeEl("input", "sb-image-file");
		imgInput.type = "file";
		imgInput.accept = "image/*";
		imgInput.dataset.existingImage = data.image || "";

		row.append(top, front, colorWrap, imgInput);

		if (setType === "quiz") {
			const optsGrid = makeEl("div", "");
			optsGrid.style.cssText = "display:grid; grid-template-columns:1fr 1fr; gap:6px;";
			const opts = Array.isArray(data.options) && data.options.length === 4 ? data.options : ["", "", "", ""];
			["A", "B", "C", "D"].forEach((lbl, idx) => {
				const oi = makeEl("input", `sb-opt-${idx}`);
				oi.type = "text";
				oi.placeholder = `Đáp án ${lbl}`;
				oi.value = opts[idx] || "";
				optsGrid.append(oi);
			});
			const correctSel = makeEl("select", "sb-correct");
			["A", "B", "C", "D"].forEach((lbl, idx) => {
				const op = makeEl("option", "", `Đáp án đúng: ${lbl}`);
				op.value = String(idx);
				if (Number(data.correctIndex || 0) === idx) op.selected = true;
				correctSel.append(op);
			});
			const expl = makeEl("input", "sb-back");
			expl.type = "text";
			expl.placeholder = "Giải thích đáp án (tùy chọn)...";
			expl.value = data.explanation || data.back || "";
			row.append(optsGrid, correctSel, expl);
		} else {
			const back = makeEl("input", "sb-back");
			back.type = "text";
			back.placeholder = "Mặt sau (Định nghĩa / Đáp án)...";
			back.value = data.back || "";
			row.append(back);
		}
		container.append(row);
	}

	document.getElementById("btn-open-studyset-builder")?.addEventListener("click", () => {
		state.editingStudySetId = null;
		document.getElementById("studyset-builder-title").textContent = "Tạo Bộ thẻ / Đề ôn tập";
		document.getElementById("studyset-builder-form").reset();
		document.getElementById("studyset-items-builder").replaceChildren();
		addBuilderItemRow();
		addBuilderItemRow();
		openModal("studyset-builder-overlay");
	});

	document.getElementById("studyset-type-select")?.addEventListener("change", () => {
		document.getElementById("studyset-items-builder").replaceChildren();
		addBuilderItemRow();
	});

	document.getElementById("btn-add-studyset-item")?.addEventListener("click", () => addBuilderItemRow());

	document.getElementById("studyset-builder-form")?.addEventListener("submit", async event => {
		event.preventDefault();
		const status = document.getElementById("studyset-builder-status");
		const title = document.getElementById("studyset-title-input").value.trim();
		const subject = document.getElementById("studyset-subject-input").value.trim();
		const kind = document.getElementById("studyset-type-select").value;
		const pinned = document.getElementById("studyset-pin-checkbox").checked;

		status.textContent = "Đang xử lý ảnh & lưu...";
		try {
			const rows = Array.from(document.querySelectorAll("#studyset-items-builder .study-builder-item"));
			const cards = [];
			for (const row of rows) {
				const front = row.querySelector(".sb-front")?.value.trim() || "";
				const back = row.querySelector(".sb-back")?.value.trim() || "";
				const textColor = row.querySelector(".sb-color")?.value || "#173853";
				const fileInput = row.querySelector(".sb-image-file");
				let image = fileInput?.dataset.existingImage || "";
				if (fileInput?.files?.[0]) image = await toOptimizedImage(fileInput.files[0], 720);
				if (!front) continue;
				if (kind === "quiz") {
					const options = [0, 1, 2, 3].map(i => row.querySelector(`.sb-opt-${i}`)?.value.trim() || "");
					const correctIndex = Number(row.querySelector(".sb-correct")?.value || 0);
					cards.push({ front, options, correctIndex, explanation: back, textColor, image });
				} else {
					cards.push({ front, back, textColor, image });
				}
			}
			if (!cards.length) throw new Error("Hãy nhập ít nhất 1 thẻ hoặc câu hỏi.");

			if (state.editingStudySetId) {
				await api(`/api/study-sets/${encodeURIComponent(state.editingStudySetId)}`, {
					method: "PATCH",
					body: JSON.stringify({ title, subject, kind, cards, pinned })
				});
			} else {
				await api("/api/study-sets", {
					method: "POST",
					body: JSON.stringify({ title, subject, kind, cards, pinned })
				});
			}
			closeModal("studyset-builder-overlay");
			alert("Đã lưu bộ ôn tập!");
			await loadFullProfile();
		} catch (err) {
			status.textContent = err.message;
		}
	});

	function openStudySetPlayer(studySet, startChallenge = false) {
		const titleEl = document.getElementById("studyset-player-title");
		const bodyEl = document.getElementById("studyset-player-body");
		if (!titleEl || !bodyEl) return;
		titleEl.textContent = studySet.title;

		const items = Array.isArray(studySet.cards) ? studySet.cards : (studySet.items || []);
		if (!items.length) {
			bodyEl.innerHTML = `<p class="profile-extra-empty">Bộ học liệu này chưa có thẻ nào.</p>`;
			openModal("studyset-player-overlay");
			return;
		}
		const kind = studySet.kind || studySet.setType;
		if (kind === "quiz") runQuizPlayer(studySet, items, bodyEl, startChallenge);
		else runFlashcardPlayer(studySet, items, bodyEl);
		openModal("studyset-player-overlay");
	}

	function runFlashcardPlayer(studySet, items, bodyEl) {
		const queue = items.map((_, i) => i);
		let mastered = 0;

		function renderCard() {
			bodyEl.replaceChildren();
			if (!queue.length) {
				const done = makeEl("div", "empty-illustration-box");
				done.innerHTML = `<h4>Hoàn thành lượt ôn tập!</h4><p>Bạn đã nắm vững toàn bộ ${items.length} thẻ trong bộ "${escapeHtml(studySet.title)}".</p>`;
				const replay = makeEl("button", "btn-auth", "Ôn lại từ đầu");
				replay.type = "button";
				replay.style.width = "auto";
				replay.onclick = () => runFlashcardPlayer(studySet, items, bodyEl);
				done.append(replay);
				bodyEl.append(done);
				api(`/api/study-sets/${encodeURIComponent(studySet.id)}/attempt`, {
					method: "POST",
					body: JSON.stringify({ score: items.length, total: items.length, durationMs: 0 })
				}).catch(() => {});
				return;
			}

			const idx = queue[0];
			const card = items[idx];
			bodyEl.append(makeEl("div", "sr-queue-pill", `Còn lại: ${queue.length} thẻ • Đã thuộc: ${mastered}/${items.length} (Bấm vào thẻ để lật 3D)`));

			const scene = makeEl("div", "flashcard-scene");
			const inner = makeEl("div", "flashcard-inner");

			const front = makeEl("div", "flashcard-face flashcard-front");
			const fText = makeEl("div", "", card.front || "");
			fText.style.cssText = `font-size:18px; font-weight:800; color:${card.textColor || "var(--text-main)"};`;
			front.append(fText);
			if (card.image) {
				const im = makeEl("img");
				im.src = resolveMedia(card.image);
				im.alt = card.front;
				front.append(im);
			}

			const back = makeEl("div", "flashcard-face flashcard-back");
			const bText = makeEl("div", "", card.back || "(Trống)");
			bText.style.cssText = "font-size:17px; font-weight:700;";
			back.append(bText);

			inner.append(front, back);
			scene.append(inner);
			scene.addEventListener("click", () => inner.classList.toggle("is-flipped"));

			const controls = makeEl("div", "flashcard-controls");
			const btnKnown = makeEl("button", "btn-fc-known", "Đã thuộc (Xanh lá)");
			btnKnown.type = "button";
			btnKnown.onclick = () => {
				queue.shift();
				mastered++;
				renderCard();
			};

			const btnReview = makeEl("button", "btn-fc-review", "Cần ôn lại (+3 thẻ sau)");
			btnReview.type = "button";
			btnReview.onclick = () => {
				const current = queue.shift();
				queue.splice(Math.min(3, queue.length), 0, current);
				renderCard();
			};

			controls.append(btnReview, btnKnown);
			bodyEl.append(scene, controls);
		}
		renderCard();
	}

	function runQuizPlayer(studySet, items, bodyEl, isChallenge) {
		let idx = 0;
		let score = 0;
		const startedAt = Date.now();
		let timerInterval = null;

		function renderQuestion() {
			bodyEl.replaceChildren();
			if (idx >= items.length) {
				if (timerInterval) clearInterval(timerInterval);
				const durationMs = Date.now() - startedAt;
				const sec = (durationMs / 1000).toFixed(1);
				bodyEl.innerHTML = `<div class="empty-illustration-box"><h4>Kết quả: ${score}/${items.length} câu đúng</h4><p>Thời gian hoàn thành: ${sec} giây</p></div>`;
				api(`/api/study-sets/${encodeURIComponent(studySet.id)}/attempt`, {
					method: "POST",
					body: JSON.stringify({ score, total: items.length, durationMs })
				}).then(res => {
					const top3 = res.studySet?.leaderboard || studySet.leaderboard || [];
					if (top3.length) renderLeaderboard(top3, bodyEl);
				}).catch(() => {});
				return;
			}

			if (isChallenge) {
				const timerBar = makeEl("div", "challenge-timer-bar");
				timerBar.innerHTML = `<span>CHẾ ĐỘ THÁCH ĐẤU · Câu ${idx + 1}/${items.length}</span><span id="quiz-live-timer">0.0s</span>`;
				bodyEl.append(timerBar);
				if (!timerInterval) {
					timerInterval = setInterval(() => {
						const t = document.getElementById("quiz-live-timer");
						if (!t) { clearInterval(timerInterval); timerInterval = null; return; }
						t.textContent = `${((Date.now() - startedAt) / 1000).toFixed(1)}s`;
					}, 100);
				}
			} else {
				bodyEl.append(makeEl("div", "sr-queue-pill", `Câu hỏi ${idx + 1} / ${items.length} • Điểm: ${score}`));
			}

			const q = items[idx];
			const qTitle = makeEl("h4", "", q.front);
			qTitle.style.cssText = `font-size:17px; color:${q.textColor || "var(--text-main)"};`;
			bodyEl.append(qTitle);
			if (q.image) {
				const im = makeEl("img");
				im.src = resolveMedia(q.image);
				im.style.cssText = "max-height:160px; border-radius:8px; object-fit:cover;";
				bodyEl.append(im);
			}

			const optsList = makeEl("div", "quiz-options-list");
			const explBox = makeEl("p", "profile-extra-hint", "");
			const nextBtn = makeEl("button", "btn-auth", idx + 1 >= items.length ? "Xem kết quả" : "Câu tiếp theo →");
			nextBtn.type = "button";
			nextBtn.hidden = true;
			nextBtn.onclick = () => { idx++; renderQuestion(); };

			(q.options || []).forEach((optText, oIdx) => {
				if (!optText) return;
				const btn = makeEl("button", "quiz-option-btn", `${["A", "B", "C", "D"][oIdx]}. ${optText}`);
				btn.type = "button";
				btn.onclick = () => {
					optsList.querySelectorAll("button").forEach(b => { b.disabled = true; });
					const correctIdx = Number(q.correctIndex || 0);
					if (oIdx === correctIdx) {
						btn.classList.add("is-correct");
						score++;
					} else {
						btn.classList.add("is-wrong");
						optsList.querySelectorAll("button")[correctIdx]?.classList.add("is-correct");
					}
					if (q.explanation) explBox.textContent = `Giải thích: ${q.explanation}`;
					nextBtn.hidden = false;
				};
				optsList.append(btn);
			});

			bodyEl.append(optsList, explBox, nextBtn);
			if (Array.isArray(studySet.leaderboard) && studySet.leaderboard.length) {
				renderLeaderboard(studySet.leaderboard, bodyEl);
			}
		}
		renderQuestion();
	}

	function renderLeaderboard(top3, container) {
		const box = makeEl("div", "challenge-leaderboard");
		box.append(makeEl("strong", "", "BXH Top 3 Thách đấu"));
		top3.slice(0, 3).forEach((row, i) => {
			const r = makeEl("div", "leaderboard-row");
			r.innerHTML = `<span>#${i + 1} ${escapeHtml(row.name || row.userName || "Bạn học")}</span><strong>${row.score}/${row.total} (${((row.durationMs || 0) / 1000).toFixed(1)}s)</strong>`;
			box.append(r);
		});
		container.append(box);
	}

	function renderStudySets(sets, isOwner) {
		const list = document.getElementById("profile-studysets-list");
		if (!list) return;
		list.replaceChildren();
		if (!sets.length) {
			list.append(makeEl("p", "profile-extra-empty", "Chưa có bộ thẻ hay đề ôn tập nào."));
			return;
		}
		sets.forEach(s => {
			const kind = s.kind || s.setType;
			const cards = s.cards || s.items || [];
			const pinned = s.pinned ?? s.isPinned;
			const count = s.studyCount ?? s.playCount ?? 0;

			const card = makeEl("article", "study-set-card");
			card.append(makeEl("span", "study-set-badge", `${kind === "quiz" ? "Quiz" : "Flashcard"} · ${s.subject || "Tổng hợp"}`));
			card.append(makeEl("strong", "", `${pinned ? "[Đã ghim] " : ""}${s.title}`));
			card.append(makeEl("p", "profile-extra-hint", `${cards.length} thẻ/câu · ${count} lượt học`));

			const actions = makeEl("div", "study-set-actions");
			const btnStudy = makeEl("button", "study-set-btn primary", kind === "quiz" ? "Làm bài" : "Học Flashcard");
			btnStudy.type = "button";
			btnStudy.onclick = () => openStudySetPlayer(s, false);
			actions.append(btnStudy);

			if (kind === "quiz") {
				const btnChal = makeEl("button", "study-set-btn challenge", "Thách đấu");
				btnChal.type = "button";
				btnChal.onclick = () => openStudySetPlayer(s, true);
				actions.append(btnChal);
			}

			if (state.viewerUser && !isOwner) {
				const btnFork = makeEl("button", "study-set-btn", "Fork & Sửa");
				btnFork.type = "button";
				btnFork.onclick = async () => {
					await api(`/api/study-sets/${encodeURIComponent(s.id)}/fork`, { method: "POST" });
					alert("Đã sao chép bộ ôn tập về kho của bạn!");
				};
				actions.append(btnFork);
			}

			if (isOwner) {
				const btnPost = makeEl("button", "study-set-btn", "Đăng lên Feed");
				btnPost.type = "button";
				btnPost.onclick = async () => {
					await api("/api/posts", {
						method: "POST",
						body: JSON.stringify({
							content: `Mình vừa chia sẻ bộ ôn tập "${s.title}" (${cards.length} câu/thẻ). Vào thử sức ngay nhé!`,
							studySetId: s.id,
							visibility: "public"
						})
					});
					alert("Đã chia sẻ lên Bảng tin!");
				};
				const btnDel = makeEl("button", "profile-extra-delete", "Xóa");
				btnDel.type = "button";
				btnDel.onclick = async () => {
					const ok = await window.dieunwConfirm("Xóa bộ ôn tập này?", { danger: true });
					if (!ok) return;
					await api(`/api/study-sets/${encodeURIComponent(s.id)}`, { method: "DELETE" });
					await loadFullProfile();
				};
				actions.append(btnPost, btnDel);
			}
			card.append(actions);
			list.append(card);
		});
	}

	// =========================================================
	// SAVED & SHARED MATERIALS TAB
	// =========================================================
	async function loadSavedMaterialsTab() {
		const container = document.getElementById("profile-materials-list");
		if (!container) return;
		container.innerHTML = `<p class="profile-extra-empty">Đang tải tài liệu...</p>`;
		try {
			const [bookmarksData, postsData] = await Promise.all([
				state.isSelf ? api("/api/bookmarks").catch(() => ({ resources: [] })) : Promise.resolve({ resources: [] }),
				api("/api/posts").catch(() => ({ posts: [] }))
			]);
			const targetId = String(state.profileData?.user?.id || "");
			const shared = (postsData.posts || []).filter(p => p.type === "study-resource" && String(p.userId) === targetId);
			const saved = bookmarksData.resources || [];

			container.replaceChildren();
			const combined = [
				...shared.map(r => ({ ...r, _tag: "Đã chia sẻ" })),
				...saved.map(r => ({ ...r, _tag: "Đã lưu từ Kệ sách" }))
			];
			if (!combined.length) {
				container.append(makeEl("p", "profile-extra-empty", "Chưa có tài liệu nào được chia sẻ hoặc lưu."));
				return;
			}
			combined.forEach(res => {
				const card = makeEl("article", "study-set-card");
				card.append(makeEl("span", "study-set-badge", `${res._tag} · ${res.subject || "Tài liệu"}`));
				card.append(makeEl("strong", "", res.title || "Tài liệu học tập"));
				if (res.description) card.append(makeEl("p", "profile-extra-hint", res.description));
				const href = resolveMedia(res.fileUrl || res.resourceUrl || "");
				if (href) {
					const link = makeEl("a", "study-set-btn primary", "Mở tài liệu");
					link.href = href;
					link.target = "_blank";
					link.rel = "noopener noreferrer";
					link.style.width = "max-content";
					link.style.textDecoration = "none";
					card.append(link);
				}
				container.append(card);
			});
		} catch (err) {
			container.innerHTML = `<p class="profile-extra-empty">${escapeHtml(err.message)}</p>`;
		}
	}

	// =========================================================
	// ACHIEVEMENTS, INTERESTS & ALBUM
	// =========================================================
	function renderAchievements(list, locked, isOwner) {
		const container = document.getElementById("profile-achievements-list");
		if (!container) return;
		container.replaceChildren();
		if (locked) {
			container.append(makeEl("p", "profile-extra-empty", "Người dùng đã giới hạn quyền xem Góc thành tích."));
			return;
		}
		if (!list.length) {
			container.append(makeEl("p", "profile-extra-empty", "Chưa có thành tích nào được thêm."));
			return;
		}
		list.forEach(a => {
			const item = makeEl("article", "profile-achievement-item");
			item.append(makeEl("span", "profile-achievement-tag", a.title));
			if (a.certificateImage) {
				const link = makeEl("a", "profile-certificate-link");
				link.href = resolveMedia(a.certificateImage);
				link.target = "_blank";
				link.rel = "noopener noreferrer";
				const img = makeEl("img", "profile-certificate-image");
				img.src = resolveMedia(a.certificateImage);
				img.alt = a.title;
				link.append(img, makeEl("span", "", "Xem chứng nhận"));
				item.append(link);
			}
			if (isOwner) {
				const del = makeEl("button", "profile-extra-delete", "Xóa");
				del.type = "button";
				del.onclick = async () => {
					const ok = await window.dieunwConfirm("Xóa thành tích này?", { danger: true });
					if (!ok) return;
					await api(`/api/profile/achievements/${encodeURIComponent(a.id)}`, { method: "DELETE" });
					await loadFullProfile();
				};
				item.append(del);
			}
			container.append(item);
		});
	}

	function renderInterests(list, isOwner) {
		const container = document.getElementById("profile-interests-list");
		if (!container) return;
		container.replaceChildren();
		if (!list.length) {
			container.append(makeEl("p", "profile-extra-empty", "Chưa có sở thích nào."));
			return;
		}
		list.forEach(item => {
			const tag = makeEl("span", "profile-interest-tag");
			tag.append(makeEl("span", "", item.name));
			if (isOwner) {
				const del = makeEl("button", "profile-extra-delete", "×");
				del.type = "button";
				del.onclick = async () => {
					await api(`/api/profile/interests/${encodeURIComponent(item.id)}`, { method: "DELETE" });
					await loadFullProfile();
				};
				tag.append(del);
			}
			container.append(tag);
		});
	}

	function renderAlbum(photos, locked, isOwner) {
		const container = document.getElementById("profile-album-list");
		if (!container) return;
		container.replaceChildren();
		if (locked) {
			container.append(makeEl("p", "profile-extra-empty", "Người dùng đã giới hạn quyền xem Album ảnh."));
			return;
		}
		if (!photos.length) {
			container.append(makeEl("p", "profile-extra-empty", "Chưa có ảnh nào trong album."));
			return;
		}
		photos.forEach(photo => {
			const card = makeEl("article", "profile-album-item");
			const img = makeEl("img", "profile-album-image");
			img.src = resolveMedia(photo.image);
			img.alt = photo.caption || "Ảnh album";
			img.loading = "lazy";
			card.append(img);
			if (photo.caption) card.append(makeEl("p", "profile-album-caption", photo.caption));
			if (isOwner) {
				const del = makeEl("button", "profile-extra-delete", "Xóa");
				del.type = "button";
				del.onclick = async () => {
					await api(`/api/profile/photos/${encodeURIComponent(photo.id)}`, { method: "DELETE" });
					await loadFullProfile();
				};
				card.append(del);
			}
			container.append(card);
		});
	}

	// =========================================================
	// E-STUDENT QR CARD (CHỐNG LỒI + TÙY CHỈNH + TẢI 3X SIÊU NÉT)
	// =========================================================
	function applyEcardPreviewStyle(user) {
		const card = document.getElementById("ecard-preview-card");
		if (!card) return;
		const ec = user?.ecardConfig || {};
		const bg1 = ec.bg1 || "#0f6c5c";
		const bg2 = ec.bg2 || "#122b49";
		card.style.background = `linear-gradient(135deg, ${bg1}, ${bg2})`;
		const taglineEl = document.getElementById("ecard-tagline-label");
		if (taglineEl) {
			if (ec.tagline) {
				taglineEl.textContent = `“${ec.tagline}”`;
				taglineEl.hidden = false;
			} else {
				taglineEl.hidden = true;
			}
		}
	}

	document.getElementById("btn-ecard-open")?.addEventListener("click", () => {
		const user = state.profileData?.user || state.viewerUser;
		if (!user) return;
		document.getElementById("ecard-avatar-img").src = resolveMedia(user.avatar) || "./DIEU.avif";
		document.getElementById("ecard-name-label").textContent = user.name || "Học sinh NQD";
		document.getElementById("ecard-class-label").textContent = user.studentClass ? `Lớp ${user.studentClass}` : "Học sinh trường NQD";
		document.getElementById("ecard-cohort-label").textContent = user.cohort || "NQD";
		document.getElementById("ecard-email-label").textContent = user.email || "";

		const ec = user.ecardConfig || {};
		const bg1In = document.getElementById("ecard-bg1");
		const bg2In = document.getElementById("ecard-bg2");
		const tagIn = document.getElementById("ecard-tagline-input");
		if (bg1In) bg1In.value = ec.bg1 || "#0f6c5c";
		if (bg2In) bg2In.value = ec.bg2 || "#122b49";
		if (tagIn) tagIn.value = ec.tagline || "";
		applyEcardPreviewStyle(user);

		const profileUrl = `${location.origin}${location.pathname}?userId=${encodeURIComponent(user.id)}`;
		drawQrToCanvas(document.getElementById("ecard-qr-canvas"), profileUrl);
		openModal("ecard-modal-overlay");
	});

	document.getElementById("btn-toggle-ecard-custom")?.addEventListener("click", () => {
		const panel = document.getElementById("ecard-custom-panel");
		const btn = document.getElementById("btn-toggle-ecard-custom");
		if (!panel) return;
		panel.hidden = !panel.hidden;
		if (btn) btn.textContent = panel.hidden ? "Tùy chỉnh thẻ học sinh ▾" : "Thu gọn phần tùy chỉnh ▴";
	});

	document.getElementById("btn-save-ecard-custom")?.addEventListener("click", async () => {
		const bg1 = document.getElementById("ecard-bg1")?.value || "#0f6c5c";
		const bg2 = document.getElementById("ecard-bg2")?.value || "#122b49";
		const tagline = document.getElementById("ecard-tagline-input")?.value.trim() || "";
		try {
			const res = await api("/api/users/me", {
				method: "PATCH",
				body: JSON.stringify({ ecardConfig: { bg1, bg2, tagline } })
			});
			if (res.user) {
				state.viewerUser = res.user;
				if (state.profileData) state.profileData.user = res.user;
				localStorage.setItem("dieuNwUser", JSON.stringify(res.user));
				applyEcardPreviewStyle(res.user);
			}
			alert("Đã lưu kiểu Thẻ học sinh!");
		} catch (err) {
			alert(err.message);
		}
	});

	document.getElementById("btn-copy-profile-link")?.addEventListener("click", async () => {
		const user = state.profileData?.user || state.viewerUser;
		if (!user) return;
		const url = `${location.origin}${location.pathname}?userId=${encodeURIComponent(user.id)}`;
		await navigator.clipboard?.writeText(url).catch(() => {});
		alert("Đã sao chép liên kết hồ sơ!");
	});

	document.getElementById("btn-download-ecard")?.addEventListener("click", async () => {
		const user = state.profileData?.user || state.viewerUser;
		if (!user) return;
		const url = `${location.origin}${location.pathname}?userId=${encodeURIComponent(user.id)}`;
		await exportHighResEcardPng(user, url);
		alert("Đã tải ảnh Thẻ học sinh độ phân giải cao (2280×1290px)!");
	});

	// =========================================================
	// DIEUNW+ MODAL (GRADIENT + KHUNG + NỀN WEB CÁ NHÂN + GHOST MODE + STICKER)
	// =========================================================
	function updateSiteBgUi(cfg) {
		state.draftSiteBg = cfg && typeof cfg === "object" ? { ...cfg } : { mode: "default", value: "" };
		const labelEl = document.getElementById("plus-sitebg-label");
		const names = { default: "Mặc định", aurora: "Cực quang", sunset: "Hoàng hôn", forest: "Rừng thông", cherry: "Anh đào", midnight: "Đêm sâu" };
		if (labelEl) {
			if (state.draftSiteBg.mode === "default") labelEl.textContent = "Đang chọn: Mặc định";
			else if (state.draftSiteBg.mode === "preset") labelEl.textContent = `Đang chọn giao diện: ${names[state.draftSiteBg.value] || state.draftSiteBg.value}`;
			else if (state.draftSiteBg.mode === "color") labelEl.textContent = `Đang chọn màu: ${state.draftSiteBg.value}`;
			else if (state.draftSiteBg.mode === "image") labelEl.textContent = "Đang chọn ảnh nền riêng từ thiết bị";
		}
		document.querySelectorAll("#plus-sitebg-presets button").forEach(btn => {
			const isActive = btn.dataset.bgMode === state.draftSiteBg.mode && (btn.dataset.bgVal || "") === (state.draftSiteBg.value || "");
			btn.classList.toggle("active", isActive);
		});
		window.dieunwApplySiteBg?.(state.draftSiteBg);
	}

	async function renderDieunwPlusModal() {
		const user = state.profileData?.user || state.viewerUser;
		if (!user) return;
		document.getElementById("plus-grad-1").value = user.themePrimary || "#1769aa";
		document.getElementById("plus-grad-2").value = user.themeSecondary || "#2298f8";
		document.getElementById("plus-ghost-mode").checked = Boolean(user.ghostMode);
		document.getElementById("plus-privacy-album").value = user.privacyAlbum || "public";
		document.getElementById("plus-privacy-achievements").value = user.privacyAchievements || "public";
		document.getElementById("plus-privacy-activity").value = user.privacyActivity || "public";
		document.getElementById("plus-study-points-badge").textContent = `${user.studyPoints || 0} điểm tự học`;
		updateSiteBgUi(user.siteBg || { mode: "default", value: "" });

		const unlocked = new Set(Array.isArray(user.unlockedFrames) ? user.unlockedFrames : ["none"]);
		const shopGrid = document.getElementById("plus-frame-shop-grid");
		shopGrid.replaceChildren();
		FRAME_CATALOG.forEach(frame => {
			const owned = unlocked.has(frame.id) || frame.cost === 0;
			const active = (user.activeAvatarFrame || "none") === frame.id;
			const card = makeEl("div", `frame-shop-card${active ? " is-active" : ""}`);
			card.append(makeEl("strong", "", frame.name));
			card.append(makeEl("span", "profile-extra-hint", owned ? "Đã sở hữu" : `${frame.cost} điểm tự học`));

			const btn = makeEl("button", `study-set-btn${active ? " primary" : ""}`, active ? "Đang dùng" : owned ? "Áp dụng" : "Mở khóa");
			btn.type = "button";
			btn.onclick = async () => {
				try {
					if (!owned) {
						const res = await api("/api/study/frames/unlock", {
							method: "POST",
							body: JSON.stringify({ frameId: frame.id })
						});
						if (res.user) {
							state.viewerUser = res.user;
							localStorage.setItem("dieuNwUser", JSON.stringify(res.user));
						}
					}
					const res2 = await api("/api/users/me", {
						method: "PATCH",
						body: JSON.stringify({ activeAvatarFrame: frame.id })
					});
					if (res2.user) {
						state.viewerUser = res2.user;
						localStorage.setItem("dieuNwUser", JSON.stringify(res2.user));
					}
					await loadFullProfile();
					renderDieunwPlusModal();
				} catch (err) {
					document.getElementById("plus-save-status").textContent = err.message;
				}
			};
			card.append(btn);
			shopGrid.append(card);
		});

		await refreshStickersInModal();
	}

	document.querySelectorAll("#plus-sitebg-presets button").forEach(btn => {
		btn.addEventListener("click", () => {
			updateSiteBgUi({ mode: btn.dataset.bgMode, value: btn.dataset.bgVal || "" });
		});
	});
	document.getElementById("plus-sitebg-color")?.addEventListener("input", e => {
		updateSiteBgUi({ mode: "color", value: e.target.value });
	});
	document.getElementById("plus-sitebg-file")?.addEventListener("change", async e => {
		const file = e.target.files?.[0];
		if (!file) return;
		try {
			const dataUrl = await toOptimizedImage(file, 1600);
			updateSiteBgUi({ mode: "image", value: dataUrl });
		} catch (err) {
			alert(err.message);
		}
	});

	async function refreshStickersInModal() {
		const listEl = document.getElementById("plus-stickers-list");
		if (!listEl) return;
		try {
			const data = await api("/api/stickers");
			const stickers = data.stickers || [];
			listEl.replaceChildren();
			if (!stickers.length) {
				listEl.append(makeEl("p", "profile-extra-empty", "Chưa có sticker nào."));
				return;
			}
			stickers.forEach(st => {
				const box = makeEl("div", "sticker-thumb-btn");
				box.style.position = "relative";
				const im = makeEl("img");
				im.src = resolveMedia(st.image || st.imageUrl);
				im.alt = st.name || "Sticker";
				box.append(im);
				const ownerId = st.owner_id || st.ownerUserId;
				if (state.viewerUser && String(ownerId) === String(state.viewerUser.id)) {
					const x = makeEl("button", "admin-remove-btn", "×");
					x.type = "button";
					x.style.cssText = "position:absolute; top:2px; right:3px; background:rgba(255,255,255,0.9); border-radius:50%; width:16px; height:16px; font-size:11px;";
					x.onclick = async () => {
						await api(`/api/stickers/${encodeURIComponent(st.id)}`, { method: "DELETE" });
						refreshStickersInModal();
					};
					box.append(x);
				}
				listEl.append(box);
			});
		} catch {
			listEl.replaceChildren();
		}
	}

	document.getElementById("btn-dieunw-plus")?.addEventListener("click", async () => {
		await renderDieunwPlusModal();
		openModal("dieunw-plus-overlay");
	});

	document.querySelectorAll(".gradient-swatch-btn").forEach(btn => {
		btn.addEventListener("click", () => {
			document.getElementById("plus-grad-1").value = btn.dataset.g1;
			document.getElementById("plus-grad-2").value = btn.dataset.g2;
		});
	});

	document.getElementById("btn-add-sticker")?.addEventListener("click", async () => {
		const file = document.getElementById("plus-sticker-file").files[0];
		const name = document.getElementById("plus-sticker-name").value.trim() || "Sticker";
		const status = document.getElementById("plus-save-status");
		if (!file) {
			status.textContent = "Hãy chọn file PNG/WEBP/GIF làm sticker.";
			return;
		}
		try {
			status.textContent = "Đang tải sticker...";
			const image = await toOptimizedImage(file, 256);
			await api("/api/stickers", {
				method: "POST",
				body: JSON.stringify({ name, image })
			});
			document.getElementById("plus-sticker-name").value = "";
			document.getElementById("plus-sticker-file").value = "";
			status.textContent = "Đã thêm sticker vào bộ sưu tập!";
			await refreshStickersInModal();
		} catch (err) {
			status.textContent = err.message;
		}
	});

	document.getElementById("btn-save-dieunw-plus")?.addEventListener("click", async () => {
		const status = document.getElementById("plus-save-status");
		status.textContent = "Đang lưu cài đặt...";
		try {
			const payload = {
				themePrimary: document.getElementById("plus-grad-1").value,
				themeSecondary: document.getElementById("plus-grad-2").value,
				ghostMode: document.getElementById("plus-ghost-mode").checked,
				privacyAlbum: document.getElementById("plus-privacy-album").value,
				privacyAchievements: document.getElementById("plus-privacy-achievements").value,
				privacyActivity: document.getElementById("plus-privacy-activity").value,
				siteBg: state.draftSiteBg
			};
			const data = await api("/api/users/me", {
				method: "PATCH",
				body: JSON.stringify(payload)
			});
			if (data.user) {
				state.viewerUser = data.user;
				localStorage.setItem("dieuNwUser", JSON.stringify(data.user));
				window.updateNavAvatar?.(data.user);
			}
			closeModal("dieunw-plus-overlay");
			alert("Đã lưu cài đặt DIEUNW+ & Nền website!");
			await loadFullProfile();
		} catch (err) {
			status.textContent = err.message;
		}
	});

	// =========================================================
	// RBAC PRIVILEGED WORKSPACE
	// =========================================================
	async function loadPrivilegedWorkspace() {
		const mount = document.getElementById("privileged-workspace-mount");
		if (!mount) return;
		mount.replaceChildren();
		if (!state.isSelf || !state.viewerUser) return;

		try {
			const data = await api("/api/admin/workspace");
			if (!data.isAdmin && !data.isModerator) return;
			state.modWorkspaceData = data;
			renderPrivilegedWorkspace(mount, data);
		} catch {
			mount.replaceChildren();
		}
	}

	function renderPrivilegedWorkspace(mount, data) {
		mount.replaceChildren();

		if (data.isAdmin) {
			const adminSec = makeEl("section", "admin-tools");
			adminSec.innerHTML = `
				<div>
					<p class="clubs-eyebrow">QUẢN TRỊ HỆ THỐNG (RBAC)</p>
					<h2>Quản lý Admin &amp; Ban duyệt bài</h2>
				</div>
				<form id="dyn-admin-add-form" class="admin-add-form">
					<label for="dyn-admin-email-input">Thêm Admin (Email trường)</label>
					<div class="admin-add-row">
						<input id="dyn-admin-email-input" type="email" placeholder="ten@nqd.edu.vn" required>
						<button class="clubs-button" type="submit">Thêm Admin</button>
					</div>
					<p id="dyn-admin-status" class="clubs-form-status"></p>
				</form>
				<ul id="dyn-admin-list" class="admin-list"></ul>
				<hr class="admin-tools-divider">
				<form id="dyn-mod-add-form" class="admin-add-form">
					<label for="dyn-mod-email-input">Thêm Ban duyệt bài (Email trường)</label>
					<div class="admin-add-row">
						<input id="dyn-mod-email-input" type="email" placeholder="duyetbai@nqd.edu.vn" required>
						<button class="clubs-button" type="submit">Thêm Ban duyệt bài</button>
					</div>
					<p id="dyn-mod-status" class="clubs-form-status"></p>
				</form>
				<ul id="dyn-mod-list" class="admin-list"></ul>
			`;
			mount.append(adminSec);

			const adminUl = adminSec.querySelector("#dyn-admin-list");
			(data.admins || []).forEach(em => adminUl.append(makeEl("li", "", em)));

			const modUl = adminSec.querySelector("#dyn-mod-list");
			(data.moderators || []).forEach(em => {
				const li = makeEl("li", "", `${em} `);
				const rm = makeEl("button", "admin-remove-btn", "×");
				rm.type = "button";
				rm.onclick = async () => {
					await api(`/api/moderators/${encodeURIComponent(em)}`, { method: "DELETE" });
					await loadPrivilegedWorkspace();
				};
				li.append(rm);
				modUl.append(li);
			});

			adminSec.querySelector("#dyn-admin-add-form").onsubmit = async e => {
				e.preventDefault();
				const em = adminSec.querySelector("#dyn-admin-email-input").value.trim();
				const st = adminSec.querySelector("#dyn-admin-status");
				try {
					await api("/api/admins", { method: "POST", body: JSON.stringify({ email: em }) });
					st.textContent = `Đã thêm ${em} làm Admin.`;
					await loadPrivilegedWorkspace();
				} catch (err) {
					st.textContent = err.message;
				}
			};

			adminSec.querySelector("#dyn-mod-add-form").onsubmit = async e => {
				e.preventDefault();
				const em = adminSec.querySelector("#dyn-mod-email-input").value.trim();
				const st = adminSec.querySelector("#dyn-mod-status");
				try {
					await api("/api/moderators", { method: "POST", body: JSON.stringify({ email: em }) });
					st.textContent = `Đã thêm ${em} vào Ban duyệt bài.`;
					await loadPrivilegedWorkspace();
				} catch (err) {
					st.textContent = err.message;
				}
			};
		}

		const modSec = makeEl("section", "moderation-panel");
		modSec.style.marginTop = "16px";
		const postCount = (data.reportQueuePosts || []).length;
		const userCount = (data.reportQueueUsers || []).length;
		const logCount = (data.auditLogs || []).length;

		modSec.innerHTML = `
			<div>
				<p class="clubs-eyebrow">BAN DUYỆT BÀI</p>
				<h2>Hàng đợi báo cáo &amp; Nhật ký</h2>
			</div>
			<div class="mod-tabs" role="tablist">
				<button type="button" class="mod-tab${state.modTab === "posts" ? " active" : ""}" data-dyn-mod-tab="posts">Bài viết (${postCount})</button>
				<button type="button" class="mod-tab${state.modTab === "users" ? " active" : ""}" data-dyn-mod-tab="users">Tài khoản (${userCount})</button>
				<button type="button" class="mod-tab${state.modTab === "audit" ? " active" : ""}" data-dyn-mod-tab="audit">Nhật ký xử lý (${logCount})</button>
			</div>
			<div id="dyn-mod-content" class="mod-queue-list"></div>
		`;
		mount.append(modSec);

		modSec.querySelectorAll("[data-dyn-mod-tab]").forEach(btn => {
			btn.onclick = () => {
				state.modTab = btn.getAttribute("data-dyn-mod-tab");
				renderPrivilegedWorkspace(mount, data);
			};
		});

		const content = modSec.querySelector("#dyn-mod-content");
		if (state.modTab === "audit") {
			const logs = data.auditLogs || [];
			if (!logs.length) {
				content.append(makeEl("p", "profile-extra-empty", "Chưa có nhật ký xử lý nào."));
			} else {
				const list = makeEl("div", "audit-log-list");
				logs.forEach(log => {
					const item = makeEl("div", "audit-log-item");
					const actor = log.actor_name || log.actorName || log.actor_email || log.actorEmail || "Ban duyệt";
					const label = log.action_label || log.actionLabel || "Thao tác";
					const ts = log.created_at || log.createdAt || "";
					item.innerHTML = `<strong>${escapeHtml(actor)} · ${escapeHtml(label)}</strong><span class="audit-log-meta">${escapeHtml(log.detail || "")} • ${ts ? new Date(ts).toLocaleString("vi-VN") : ""}</span>`;
					list.append(item);
				});
				content.append(list);
			}
			return;
		}

		const queue = state.modTab === "users" ? (data.reportQueueUsers || []) : (data.reportQueuePosts || []);
		if (!queue.length) {
			content.append(makeEl("p", "profile-extra-empty", "Hàng đợi trống, không có báo cáo mới."));
			return;
		}

		queue.forEach(entry => {
			const card = makeEl("button", "mod-queue-card");
			card.type = "button";
			const info = makeEl("div", "mod-queue-info");
			const title = entry.targetTitle || entry.post?.name || entry.account?.name || entry.targetId;
			const preview = entry.targetPreview || entry.post?.content?.slice(0, 80) || entry.account?.email || `${entry.reportCount} báo cáo đang chờ duyệt`;
			info.append(makeEl("strong", "", title));
			info.append(makeEl("p", "", preview));
			card.append(info, makeEl("span", "mod-count-badge", `${entry.reportCount} báo cáo`));
			card.onclick = () => openModInspectModal(entry, state.modTab === "users" ? "user" : "post", title);
			content.append(card);
		});
	}

	function openModInspectModal(entry, targetType, resolvedTitle) {
		const body = document.getElementById("mod-inspect-body");
		const actions = document.getElementById("mod-inspect-actions");
		body.innerHTML = `
			<p style="font-weight:700; margin-bottom:8px;">${escapeHtml(resolvedTitle || entry.targetId)}</p>
			<div class="mod-reasons-list">
				${(entry.reasons || []).map(r => `<div class="mod-reason-item"><strong>${escapeHtml(r.reporterName || "Ẩn danh")}:</strong> ${escapeHtml(r.reason)}</div>`).join("")}
			</div>
		`;
		actions.replaceChildren();
		if (targetType === "post") {
			const delBtn = makeEl("button", "btn-logout", "Xóa bài viết vi phạm");
			delBtn.type = "button";
			delBtn.onclick = async () => {
				await api("/api/moderation/resolve", {
					method: "POST",
					body: JSON.stringify({ targetType: "post", targetId: entry.targetId, action: "delete_post" })
				});
				closeModal("mod-inspect-overlay");
				await loadPrivilegedWorkspace();
			};
			actions.append(delBtn);
		}
		const dismissBtn = makeEl("button", "btn-auth outline", "Bỏ qua / Hợp lệ");
		dismissBtn.type = "button";
		dismissBtn.style.width = "auto";
		dismissBtn.onclick = async () => {
			await api("/api/moderation/resolve", {
				method: "POST",
				body: JSON.stringify({ targetType, targetId: entry.targetId, action: "dismiss" })
			});
			closeModal("mod-inspect-overlay");
			await loadPrivilegedWorkspace();
		};
		actions.append(dismissBtn);
		openModal("mod-inspect-overlay");
	}

	document.getElementById("mod-inspect-close")?.addEventListener("click", () => closeModal("mod-inspect-overlay"));

	// =========================================================
	// TABS, ACCORDIONS & FORMS (SỬA TRIỆT ĐỂ e.currentTarget.reset)
	// =========================================================
	document.querySelectorAll("[data-profile-tab]").forEach(btn => {
		btn.addEventListener("click", () => {
			const tab = btn.getAttribute("data-profile-tab");
			document.querySelectorAll("[data-profile-tab]").forEach(b => b.classList.toggle("active", b === btn));
			document.querySelectorAll("[data-tab-panel]").forEach(p => {
				p.hidden = p.getAttribute("data-tab-panel") !== tab;
			});
			if (tab === "saved-materials") loadSavedMaterialsTab();
		});
	});

	function bindAccordionToggle(btnId, accId) {
		document.getElementById(btnId)?.addEventListener("click", () => {
			const acc = document.getElementById(accId);
			if (acc) acc.hidden = !acc.hidden;
		});
	}
	bindAccordionToggle("btn-toggle-study-tag-form", "study-tag-accordion");
	bindAccordionToggle("btn-toggle-achievement-form", "achievement-accordion");
	bindAccordionToggle("btn-toggle-interest-form", "interest-accordion");
	bindAccordionToggle("btn-toggle-album-form", "album-accordion");

	document.getElementById("btn-open-note-modal")?.addEventListener("click", () => {
		document.getElementById("note-text-input").value = state.profileData?.user?.noteText || "";
		if (!noteMusicWidget && window.dieunwCreateMusicAttachmentWidget) {
			noteMusicWidget = window.dieunwCreateMusicAttachmentWidget(document.getElementById("note-music-picker"));
		}
		openModal("note-modal-overlay");
	});

	document.getElementById("btn-save-note")?.addEventListener("click", async () => {
		const text = document.getElementById("note-text-input").value.trim();
		const statusEl = document.getElementById("note-form-status");
		const bar = window.dieunwCreateProgressBar ? window.dieunwCreateProgressBar(document.getElementById("note-upload-progress")) : { set() {}, hide() {} };
		const music = noteMusicWidget ? noteMusicWidget.getValue() : { mode: "none" };
		try {
			statusEl.textContent = "Đang lưu ghi chú...";
			bar.set(20, "Đang cập nhật Note 24h...");
			if (music.mode === "file" && music.file) {
				const fd = new FormData();
				fd.append("text", text);
				fd.append("music", music.file);
				fd.append("musicTitle", music.musicTitle || music.file.name);
				await window.dieunwUploadWithProgress(
					`${API_BASE}/api/profile/note`,
					{ method: "PUT", credentials: "include", body: fd },
					pct => bar.set(pct, `Đang tải nhạc Note... ${pct}%`)
				);
			} else {
				await api("/api/profile/note", {
					method: "PUT",
					body: JSON.stringify({
						text,
						musicUrl: music.musicUrl || "",
						musicTitle: music.musicTitle || ""
					})
				});
			}
			statusEl.textContent = "";
			closeModal("note-modal-overlay");
			alert("Đã cập nhật Ghi chú 24h!");
			await loadFullProfile();
		} catch (err) {
			statusEl.textContent = err.message;
		} finally {
			setTimeout(() => bar.hide(), 400);
		}
	});

	document.getElementById("btn-clear-note")?.addEventListener("click", async () => {
		await api("/api/profile/note", { method: "PUT", body: JSON.stringify({ text: "", musicUrl: "", musicTitle: "" }) });
		noteMusicWidget?.reset();
		closeModal("note-modal-overlay");
		await loadFullProfile();
	});

	document.getElementById("btn-open-moment-modal")?.addEventListener("click", () => openModal("moment-modal-overlay"));
	document.getElementById("moment-form")?.addEventListener("submit", async e => {
		e.preventDefault();
		const formEl = e.currentTarget;
		const status = document.getElementById("moment-form-status");
		const file = document.getElementById("moment-image-file").files[0];
		if (!file) return;
		const bar = window.dieunwCreateProgressBar ? window.dieunwCreateProgressBar(document.getElementById("moment-upload-progress")) : { set() {}, hide() {} };
		try {
			status.textContent = "Đang nén & đăng Moment...";
			bar.set(15, "Đang nén ảnh...");
			const image = await toOptimizedImage(file, 1080);
			await uploadApi(
				"/api/profile/moments",
				{ image, caption: document.getElementById("moment-caption-input").value.trim() },
				true,
				pct => bar.set(pct, `Đang đăng Moment... ${pct}%`)
			);
			formEl?.reset();
			status.textContent = "";
			closeModal("moment-modal-overlay");
			alert("Đã đăng Khoảnh khắc 24h!");
			await loadFullProfile();
		} catch (err) {
			status.textContent = err.message;
		} finally {
			setTimeout(() => bar.hide(), 400);
		}
	});

	document.getElementById("btn-open-story-modal")?.addEventListener("click", () => {
		if (!storyMusicWidget && window.dieunwCreateMusicAttachmentWidget) {
			storyMusicWidget = window.dieunwCreateMusicAttachmentWidget(document.getElementById("story-music-picker"));
		}
		openModal("story-modal-overlay");
	});

	document.getElementById("story-form")?.addEventListener("submit", async e => {
		e.preventDefault();
		const formEl = e.currentTarget;
		const status = document.getElementById("story-form-status");
		const file = document.getElementById("story-media-file").files[0];
		if (!file) return;
		const bar = window.dieunwCreateProgressBar ? window.dieunwCreateProgressBar(document.getElementById("story-upload-progress")) : { set() {}, hide() {} };
		try {
			status.textContent = "Đang tải Story lên...";
			bar.set(10, "Đang chuẩn bị Story...");
			const caption = document.getElementById("story-caption-input").value.trim();
			const durationHours = Number(document.getElementById("story-duration-select").value || 24);
			const music = storyMusicWidget ? storyMusicWidget.getValue() : { mode: "none" };

			if (file.type.startsWith("image/") && music.mode !== "file") {
				const mediaUrl = await toOptimizedImage(file, 1080);
				await uploadApi(
					"/api/stories",
					{
						mediaUrl,
						caption,
						durationHours,
						musicUrl: music.musicUrl || "",
						musicTitle: music.musicTitle || ""
					},
					true,
					pct => bar.set(pct, `Đang tải Story... ${pct}%`)
				);
			} else {
				const fd = new FormData();
				fd.append("media", file);
				fd.append("caption", caption);
				fd.append("durationHours", String(durationHours));
				if (music.mode === "file" && music.file) {
					fd.append("music", music.file);
					fd.append("musicTitle", music.musicTitle || music.file.name);
				} else if (music.musicUrl) {
					fd.append("musicUrl", music.musicUrl);
					fd.append("musicTitle", music.musicTitle || "");
				}
				await uploadApi("/api/stories", fd, false, pct => bar.set(pct, `Đang tải Story... ${pct}%`));
			}

			formEl?.reset();
			storyMusicWidget?.reset();
			status.textContent = "";
			closeModal("story-modal-overlay");
			alert("Đã đăng Story thành công!");
			await loadFullProfile();
		} catch (err) {
			status.textContent = err.message;
		} finally {
			setTimeout(() => bar.hide(), 400);
		}
	});

	// TẠO TIN NỔI BẬT (FEATURED HIGHLIGHTS)
	document.getElementById("highlight-form")?.addEventListener("submit", async e => {
		e.preventDefault();
		const formEl = e.currentTarget;
		const status = document.getElementById("highlight-form-status");
		const title = document.getElementById("highlight-title-input").value.trim();
		const caption = document.getElementById("highlight-caption-input").value.trim();
		const files = Array.from(document.getElementById("highlight-files-input").files || []);
		if (!title) return alert("Hãy nhập tên bộ sưu tập Tin nổi bật!");
		if (!files.length) return alert("Hãy chọn ít nhất 1 ảnh hoặc video cho Tin nổi bật!");

		const bar = window.dieunwCreateProgressBar ? window.dieunwCreateProgressBar(document.getElementById("highlight-upload-progress")) : { set() {}, hide() {} };
		const submitBtn = formEl.querySelector("button[type='submit']");
		if (submitBtn) submitBtn.disabled = true;

		try {
			const music = highlightMusicWidget ? highlightMusicWidget.getValue() : { mode: "none" };
			let attachedMusicUrl = music.musicUrl || "";
			let attachedMusicTitle = music.musicTitle || "";

			const items = [];
			for (let i = 0; i < files.length; i++) {
				const f = files[i];
				bar.set(Math.round(((i + 0.3) / files.length) * 80), `Đang xử lý tệp ${i + 1}/${files.length}...`);
				if (f.type.startsWith("image/")) {
					const compressed = await toOptimizedImage(f, 1080);
					items.push({
						mediaUrl: compressed,
						mediaType: "image",
						caption,
						musicUrl: i === 0 ? attachedMusicUrl : "",
						musicTitle: i === 0 ? attachedMusicTitle : ""
					});
				} else {
					const fd = new FormData();
					fd.append("file", f);
					const up = await uploadApi("/api/videos", fd, false, () => {});
					if (up?.video?.videoUrl) {
						items.push({
							mediaUrl: up.video.videoUrl,
							mediaType: "video",
							caption,
							musicUrl: i === 0 ? attachedMusicUrl : "",
							musicTitle: i === 0 ? attachedMusicTitle : ""
						});
					}
				}
			}

			if (music.mode === "file" && music.file && items.length) {
				const fdM = new FormData();
				fdM.append("audio", music.file);
				fdM.append("title", music.musicTitle || music.file.name);
				const trackRes = await uploadApi("/api/music", fdM, false, () => {});
				if (trackRes?.track?.audioUrl) {
					items[0].musicUrl = trackRes.track.audioUrl;
					items[0].musicTitle = trackRes.track.title;
				}
			}

			await uploadApi(
				"/api/profile/highlights",
				{ title, coverImage: items[0]?.mediaType === "image" ? items[0].mediaUrl : "", items },
				true,
				pct => bar.set(pct, `Đang lưu Tin nổi bật... ${pct}%`)
			);

			formEl?.reset();
			highlightMusicWidget?.reset();
			status.textContent = "";
			closeModal("highlight-modal-overlay");
			alert("Đã tạo Tin nổi bật thành công!");
			await loadFullProfile();
		} catch (err) {
			status.textContent = err.message;
		} finally {
			if (submitBtn) submitBtn.disabled = false;
			setTimeout(() => bar.hide(), 400);
		}
	});

	document.getElementById("btn-open-showcase-modal")?.addEventListener("click", () => openModal("showcase-modal-overlay"));
	document.getElementById("showcase-form")?.addEventListener("submit", async e => {
		e.preventDefault();
		const formEl = e.currentTarget;
		const status = document.getElementById("showcase-form-status");
		try {
			status.textContent = "Đang lưu...";
			const file = document.getElementById("showcase-image-file").files[0];
			const image = file ? await toOptimizedImage(file, 900) : "";
			await api("/api/profile/showcase", {
				method: "POST",
				body: JSON.stringify({
					title: document.getElementById("showcase-title-input").value.trim(),
					description: document.getElementById("showcase-desc-input").value.trim(),
					link: document.getElementById("showcase-url-input").value.trim(),
					image
				})
			});
			formEl?.reset();
			status.textContent = "";
			closeModal("showcase-modal-overlay");
			await loadFullProfile();
		} catch (err) {
			status.textContent = err.message;
		}
	});

	// STUDY TAGS FORM — ĐÃ FIX TRIỆT ĐỂ LỖI e.currentTarget.reset
	document.getElementById("study-tag-form")?.addEventListener("submit", async e => {
		e.preventDefault();
		const formEl = e.currentTarget;
		const status = document.getElementById("study-tag-status");
		const subject = document.getElementById("study-tag-input").value.trim();
		const kind = document.getElementById("study-tag-type").value;
		if (!subject) return;
		try {
			status.textContent = "Đang thêm...";
			await api("/api/profile/study-tags", {
				method: "POST",
				body: JSON.stringify({ subject, kind })
			});
			formEl?.reset();
			status.textContent = "";
			document.getElementById("study-tag-accordion").hidden = true;
			alert("Đã thêm thẻ môn học!");
			await loadFullProfile();
		} catch (err) {
			status.textContent = err.message;
		}
	});

	document.getElementById("achievement-form")?.addEventListener("submit", async e => {
		e.preventDefault();
		const formEl = e.currentTarget;
		const status = document.getElementById("achievement-status");
		try {
			status.textContent = "Đang lưu...";
			const certFile = document.getElementById("achievement-certificate").files[0];
			const certificateImage = certFile ? await toOptimizedImage(certFile, 900) : "";
			await api("/api/profile/achievements", {
				method: "POST",
				body: JSON.stringify({ title: document.getElementById("achievement-title").value.trim(), certificateImage })
			});
			formEl?.reset();
			status.textContent = "Đã thêm thành tích!";
			document.getElementById("achievement-accordion").hidden = true;
			await loadFullProfile();
		} catch (err) {
			status.textContent = err.message;
		}
	});

	document.getElementById("interest-form")?.addEventListener("submit", async e => {
		e.preventDefault();
		const formEl = e.currentTarget;
		const status = document.getElementById("interest-status");
		try {
			await api("/api/profile/interests", {
				method: "POST",
				body: JSON.stringify({ name: document.getElementById("interest-name").value.trim() })
			});
			formEl?.reset();
			status.textContent = "Đã thêm sở thích!";
			document.getElementById("interest-accordion").hidden = true;
			await loadFullProfile();
		} catch (err) {
			status.textContent = err.message;
		}
	});

	document.getElementById("album-form")?.addEventListener("submit", async e => {
		e.preventDefault();
		const formEl = e.currentTarget;
		const status = document.getElementById("album-status");
		const file = document.getElementById("album-photo").files[0];
		if (!file) return;
		try {
			status.textContent = "Đang tối ưu & tải ảnh...";
			const image = await toOptimizedImage(file, 1080);
			await api("/api/profile/photos", {
				method: "POST",
				body: JSON.stringify({ image, caption: document.getElementById("album-caption").value.trim() })
			});
			formEl?.reset();
			status.textContent = "Đã thêm ảnh vào album!";
			document.getElementById("album-accordion").hidden = true;
			await loadFullProfile();
		} catch (err) {
			status.textContent = err.message;
		}
	});

	// =========================================================
	// MASTER LOADER
	// =========================================================
	async function loadFullProfile() {
		const params = new URLSearchParams(window.location.search);
		if (params.get("clubId")) return;
		const targetId = params.get("userId") || state.targetUserId || "me";
		try {
			const data = await api(`/api/users/${encodeURIComponent(targetId)}/profile`);
			state.profileData = data;
			if (!state.viewerUser) {
				try {
					state.viewerUser = JSON.parse(localStorage.getItem("dieuNwUser") || "null");
				} catch {
					state.viewerUser = null;
				}
			}
			state.isSelf = Boolean(state.viewerUser && data.user && String(state.viewerUser.id) === String(data.user.id));
			applyThemeAndFrames(data.user, state.isSelf);
			renderNote(data.user);
			renderHighlights(data.highlights || [], state.isSelf);
			renderMoment(data.activeMoment, state.isSelf);
			renderStudyTags(data.studyTags || [], state.isSelf);
			renderShowcase(data.showcase || [], state.isSelf);
			renderStudySets(data.studySets || [], state.isSelf);
			renderAchievements(data.achievements || [], data.privacyLocked?.achievements, state.isSelf);
			renderInterests(data.interests || [], state.isSelf);
			renderAlbum(data.photos || [], data.privacyLocked?.album, state.isSelf);
			await loadPrivilegedWorkspace();
		} catch {}
	}

	window.addEventListener("dieu-profile-loaded", event => {
		const detail = event.detail || {};
		if (detail.isClub) return;
		state.viewerUser = detail.viewerUser || null;
		state.targetUserId = detail.targetUserId || "me";
		loadFullProfile();
	});

	window.addEventListener("dieu-profile-ready", () => {
		loadFullProfile();
	});

	window.DIEUNW_PROFILE = {
		loadFullProfile,
		openStudySetPlayer,
		openHighlightViewer
	};
	function nangCapDropdownQuyenRiengTu() {
	const selectIds = [
		"plus-privacy-album",
		"plus-privacy-achievements",
		"plus-privacy-activity"
	];

  	selectIds.forEach((id) => {
    	const nativeSelect = document.getElementById(id);
    	if (!nativeSelect || nativeSelect.dataset.upgraded === "1") return;
    	nativeSelect.dataset.upgraded = "1";

    	// Ẩn thẻ select mặc định nhưng vẫn giữ lại để JS cũ đọc/lưu dữ liệu
		nativeSelect.style.display = "none";

		// Tạo khung dropdown mới
		const wrapper = document.createElement("div");
		wrapper.className = "dieunw-select";

		const selectedBox = document.createElement("div");
		selectedBox.className = "dieunw-selected";
		selectedBox.innerHTML = `
		<span class="selected-text"></span>
		<svg xmlns="http://w3.org" viewBox="0 0 512 512" class="arrow">
			<path d="M233.4 406.6c12.5 12.5 32.8 12.5 45.3 0l192-192c12.5-12.5 12.5-32.8 0-45.3s-32.8-12.5-45.3 0L256 338.7 86.6 169.4c-12.5-12.5-32.8-12.5-45.3 0s-12.5 32.8 0 45.3l192 192z"></path>
		</svg>
		`;

		const optionsList = document.createElement("div");
		optionsList.className = "dieunw-options";

		// Hàm cập nhật chữ hiển thị khớp với thẻ select gốc
		function dongBoGiaoDien() {
		const currentOption = nativeSelect.options[nativeSelect.selectedIndex];
		selectedBox.querySelector(".selected-text").textContent = currentOption ? currentOption.text : "";
		
		optionsList.querySelectorAll(".dieunw-option").forEach((item) => {
			item.classList.toggle("active", item.dataset.value === nativeSelect.value);
		});
		}

		// Tạo các lựa chọn từ thẻ <option> gốc
		Array.from(nativeSelect.options).forEach((opt) => {
		const item = document.createElement("div");
		item.className = "dieunw-option";
		item.dataset.value = opt.value;
		item.textContent = opt.text;

		item.addEventListener("click", (e) => {
			e.stopPropagation();
			nativeSelect.value = opt.value;
			// Kích hoạt sự kiện change để code lưu dữ liệu cũ tự động chạy
			nativeSelect.dispatchEvent(new Event("change", { bubbles: true }));
			dongBoGiaoDien();
			wrapper.classList.remove("open");
		});

		optionsList.appendChild(item);
		});

		// Hỗ trợ bấm mở trên cả điện thoại/iPad lẫn di chuột trên máy tính
		selectedBox.addEventListener("click", (e) => {
		e.stopPropagation();
		document.querySelectorAll(".dieunw-select.open").forEach((el) => {
			if (el !== wrapper) el.classList.remove("open");
		});
		wrapper.classList.toggle("open");
		});

		wrapper.appendChild(selectedBox);
		wrapper.appendChild(optionsList);
		nativeSelect.parentNode.insertBefore(wrapper, nativeSelect.nextSibling);

		// Đồng bộ lần đầu và theo dõi nếu server nạp dữ liệu trễ
		dongBoGiaoDien();
		const observer = new MutationObserver(dongBoGiaoDien);
		observer.observe(nativeSelect, { attributes: true, childList: true, subtree: true });
		setTimeout(dongBoGiaoDien, 800);
	});

	// Bấm ra ngoài thì đóng menu
	document.addEventListener("click", () => {
		document.querySelectorAll(".dieunw-select.open").forEach((el) => el.classList.remove("open"));
	});
	}

	// Chạy hàm khi trang tải xong
	if (document.readyState === "loading") {
	document.addEventListener("DOMContentLoaded", nangCapDropdownQuyenRiengTu);
	} else {
	nangCapDropdownQuyenRiengTu();
	}
})();