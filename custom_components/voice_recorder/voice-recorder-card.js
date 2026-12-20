class VoiceRecorderCard extends HTMLElement {
    constructor() {
        super();
        this.recorder = null;
        this.isRecording = false;
        this._hass = null;
        this.MAX_DURATION = 300000;
        this.recordingTimeout = null;
        this.recorderInitialized = false;
        this._starting = false;
        this._stopping = false;
        this._session = 0;
        this._onVisibilityChange = () => {
            if (document.hidden) this.stopRecording();
        };
        this._onPageHide = () => this._disposeRecorder();
    }

    setConfig(config) {
        if (config.button_mode && !['click', 'hold'].includes(config.button_mode)) {
            throw new Error("Invalid button_mode");
        }

        if (this.config) this._disposeRecorder();
        this.config = config;
        this.options = config.event_options || null;
        this.showDropdown = config.show_dropdown !== false;
        this.notify = config.notify || false;
        this.button_mode = config.button_mode || 'click'
        const gain = Number(config.volume_gain ?? 1.0);
        this.volumeGain = Number.isFinite(gain) ? Math.max(0, Math.min(10, gain)) : 1.0;
        this.audioQuality = config.audio_quality || 'good';
        if (!this.shadowRoot) this.attachShadow({ mode: 'open' });
        this._buildCard();
    }

    _buildCard() {
        const card = document.createElement('ha-card');
        if (this.config.name) {
            card.header = this.config.name;
        }

        const style = document.createElement('style');
        style.textContent = `
            ha-card {
                border-radius: 12px;
                box-shadow: 0 2px 8px rgba(0, 0, 0, 0.1);
                background: var(--card-background-color);
                padding: 0px;
                align-items: center;
                justify-content: center;
            }
            
            .card-content {
                max-width: 100%;
                padding: 18px 12px 12px 12px;
                display: flex;
                flex-direction: row;
                align-items: center;
                justify-content: center;
                gap: 8px;
                box-sizing: border-box;
                flex-wrap: wrap;
            }
            
            ha-select {
                margin: 0;
                flex: 1 1 150px;
                min-width: 0;
                max-width: 100%;
                text-overflow: ellipsis;
            }

            ha-button {
                margin: 0;
                flex: 0 1 80px;
                max-width: 100%;
                min-width: 0;
                transition: all 0.3s ease;
                --mdc-theme-primary: var(--primary-color);
                --mdc-shape-small: 12px;
            }
            
            ha-button:hover {
                opacity: 0.9;
            }
            
            ha-button.recording::part(base) {
                background-color: #ff0000 !important;
            }

             ha-button.recording::part(base) {
                 animation: pulse-red 1.5s infinite;
             }

             @keyframes pulse-red {
                 0% { 
                     box-shadow: 0 0 0 0 rgba(255, 0, 0, 0.7);
                 }
                 70% {
                     box-shadow: 0 0 0 10px rgba(255, 0, 0, 0);
                 }
                 100% {
                     box-shadow: 0 0 0 0 rgba(255, 0, 0, 0);
                 }
             }
        `;

        // 事件名稱下拉選單
        const content = document.createElement('div');
        content.className = 'card-content';

        this._defaultEventName = this.options?.length ? String(this.options[0]) : '';
        if (this.showDropdown) {
            const eventnameSelect = document.createElement('ha-select');
            eventnameSelect.id = 'eventnameInput';

            if (this.options && this.options.length > 0) {
                eventnameSelect.options = this.options.map(o => ({
                    value: String(o),
                    label: String(o)
                }));
                eventnameSelect.value = String(this.options[0]);
            } else {
                eventnameSelect.options = [{ value: '0', label: 'Select event name' }];
                eventnameSelect.value = '0';
            }

            eventnameSelect.addEventListener('selected', (e) => {
                const newValue = String(e.detail?.value ?? e.target.value ?? '0');
                if (eventnameSelect.value !== newValue) eventnameSelect.value = newValue;
            });
            content.appendChild(eventnameSelect);
        }

        // 錄音按鈕
        const recordButton = document.createElement('ha-button');
        recordButton.raised = true;
        recordButton.id = 'recordButton';
        recordButton.innerHTML = `
          <ha-icon icon="mdi:microphone"></ha-icon>
        `;
        if (this.button_mode === 'click') {
            recordButton.addEventListener('click', () => {
                if (this.isRecording || this._starting) {
                    this.stopRecording();
                } else {
                    this.startRecording();
                }
            });
        } else {
            recordButton.addEventListener('pointerdown', (e) => {
                e.preventDefault();
                this.startRecording();
            });
            recordButton.addEventListener('pointerup', (e) => {
                e.preventDefault();
                this.stopRecording();
            });
            recordButton.addEventListener('pointercancel', () => this.stopRecording());
        }

        content.appendChild(recordButton);

        card.appendChild(style);
        card.appendChild(content);

        while (this.shadowRoot.firstChild) {
            this.shadowRoot.removeChild(this.shadowRoot.firstChild);
        }
        this.shadowRoot.appendChild(card);
    }

    static _loadRecorder() {
        if (VoiceRecorderCard._recorderLibrary) return VoiceRecorderCard._recorderLibrary;
        const loadScript = (src) => new Promise((resolve, reject) => {
            const script = document.createElement('script');
            script.src = src;
            script.onload = resolve;
            script.onerror = () => {
                script.remove();
                reject(new Error('Failed to load script'));
            };
            document.head.appendChild(script);
        });
        const base = '/voice-recorder/';
        VoiceRecorderCard._recorderLibrary = (async () => {
            if (!window.Recorder) await loadScript(base + 'recorder.mp3.min.js');
            if (!window.Recorder) throw new Error('Failed to load recorder library');
            if (window.Recorder.i18n) {
                try {
                    await loadScript(base + 'en-US.js');
                    window.Recorder.i18n.lang = 'en-US';
                } catch {
                    window.Recorder.i18n.lang = 'zh-CN';
                    console.warn('Failed to load English language pack');
                }
            }
        })().catch((error) => {
            VoiceRecorderCard._recorderLibrary = null;
            throw error;
        });
        return VoiceRecorderCard._recorderLibrary;
    }

    async initRecorder(session) {
        await VoiceRecorderCard._loadRecorder();
        if (session !== this._session) return false;
        return new Promise((resolve, reject) => {
            this._continueRecorderInit(resolve, reject, session);
        });
    }

    _continueRecorderInit(resolve, reject, session) {
        const qualitySettings = this._getQualitySettings();

        this.recorder = Recorder({
            type: "mp3",
            sampleRate: qualitySettings.sampleRate,
            bitRate: qualitySettings.bitRate,
            audioTrackSet: {
                autoGainControl: false,
                echoCancellation: true,
                noiseSuppression: true
            },
            disableEnvInFix: this.volumeGain !== 1.0,
            onProcess: (buffers, powerLevel, bufferDuration, bufferSampleRate, newBufferIdx, asyncEnd) => {
                if (this.volumeGain !== 1.0 && buffers && newBufferIdx < buffers.length) {
                    for (let i = newBufferIdx; i < buffers.length; i++) {
                        if (buffers[i] && buffers[i].length > 0) {
                            const originalBuffer = buffers[i];
                            const gainedBuffer = new Int16Array(originalBuffer.length);

                            for (let j = 0; j < originalBuffer.length; j++) {
                                let sample = originalBuffer[j] * this.volumeGain;

                                const threshold = 16384;
                                const magnitude = Math.abs(sample);
                                if (magnitude > threshold) {
                                    const headroom = 32767 - threshold;
                                    sample = Math.sign(sample) * (threshold +
                                        headroom * Math.tanh((magnitude - threshold) / headroom));
                                }

                                gainedBuffer[j] = Math.round(sample);
                            }

                            buffers[i] = gainedBuffer;

                        }
                    }
                }
                void powerLevel; void bufferDuration; void bufferSampleRate; void asyncEnd;
            }
        });

        const recorder = this.recorder;
        recorder.open(() => {
            if (session !== this._session) {
                this._closeRecorder(recorder);
                resolve(false);
                return;
            }
            this.recorderInitialized = true;
            resolve(true);
        }, (msg) => {
            this._closeRecorder(recorder);
            if (session !== this._session) resolve(false);
            else reject(new Error(msg));
        });
    }

    _getQualitySettings() {
        const qualityMap = {
            'basic': { sampleRate: 16000, bitRate: 128 },
            'good': { sampleRate: 22050, bitRate: 160 },
            'high': { sampleRate: 44100, bitRate: 192 },
            'ultra': { sampleRate: 48000, bitRate: 256 }
        };

        const settings = qualityMap[this.audioQuality] || qualityMap['good'];
        return settings;
    }

    async startRecording() {
        if (this.isRecording || this._starting || this._stopping) return;
        this._starting = true;
        const session = ++this._session;

        try {
            if (!this.recorderInitialized) {
                if (!await this.initRecorder(session)) return;
            }
            if (session !== this._session) return;

            this.recorder.start();
            this.isRecording = true;

            const button = this.shadowRoot.querySelector('#recordButton');
            button.classList.add('recording');

            this.recordingTimeout = setTimeout(() => {
                if (this.isRecording) {
                    this.stopRecording();
                    this._showMessage('Record time limit reached (300 秒)');
                }
            }, this.MAX_DURATION);

        } catch (error) {
            if (session === this._session) {
                this._closeRecorder(this.recorder);
                this._showError('Recording failed: ' + error.message);
                this.isRecording = false;
            }
        } finally {
            if (session === this._session) this._starting = false;
        }
    }

    async stopRecording() {
        if (this._starting && !this.isRecording) {
            this._disposeRecorder();
            return;
        }
        if (!this.recorder || !this.isRecording) return;

        if (this.recordingTimeout) {
            clearTimeout(this.recordingTimeout);
            this.recordingTimeout = null;
        }

        const recorder = this.recorder;
        const session = this._session;
        const finish = () => {
            if (this.recorder === recorder) this._closeRecorder(recorder);
            if (session === this._session) this._stopping = false;
        };
        const onStopError = (error) => {
            finish();
            if (session === this._session) {
                this._showError('Failed to stop recording: ' + (error?.message || error));
            }
        };

        try {
            this.isRecording = false;
            this._stopping = true;
            const button = this.shadowRoot.querySelector('#recordButton');
            button.classList.remove('recording');

            recorder.stop(async (blob, duration) => {
                finish();
                if (session !== this._session) return;
                try {
                    if (duration < 200) {
                        this._showError('Recording too short(< 200ms)');
                        return;
                    }

                    const formData = new FormData();
                    const browserID = window.browser_mod?.browserID ? window.browser_mod.browserID : '';
                    const selectValue = this.shadowRoot.querySelector('#eventnameInput')?.value ?? this._defaultEventName ?? '';
                    const eventName = (selectValue.trim() === '0' ? '' : selectValue.trim());
                    formData.append('file', blob, 'recording.mp3');
                    formData.append('browserid', browserID);
                    formData.append('eventname', eventName);
                    formData.append('user_id', this._hass.user.id);

                    const auth = this._hass.auth;
                    if (auth.expired) await VoiceRecorderCard._refreshAccessToken(auth);
                    const upload = (token) => fetch('/api/voice_recorder/upload', {
                        method: 'POST',
                        headers: { 'Authorization': `Bearer ${token}` },
                        body: formData
                    });
                    const token = auth.accessToken;
                    let response = await upload(token);
                    if (response.status === 401 && typeof auth.refreshAccessToken === 'function') {
                        if (auth.accessToken === token) await VoiceRecorderCard._refreshAccessToken(auth);
                        response = await upload(auth.accessToken);
                    }

                    if (!response.ok) {
                        const errorText = await response.text();
                        throw new Error(`Upload failed (${response.status}): ${errorText}`);
                    }

                    const result = await response.json();

                    if (result.success && this.notify) {
                        const notification = `BrowserID: ${result.browserID}\nEventName: ${result.eventName}\nFileName: ${result.filename}\nPath: ${result.path}\nUserID: ${result.user_id}`;
                        this._hass.callService('persistent_notification', 'create', {
                            message: notification,
                            title: 'Recording saved successfully'
                        });
                    } else {
                        if (!result.success) {
                            throw new Error(result.msg);
                        }
                    }

                } catch (error) {
                    this._showError('Failed to save recording: ' + error.message);
                }
            }, onStopError);
        } catch (error) {
            this.isRecording = false;
            onStopError(error);
        }
    }

    _showError(message) {
        if (this._hass) {
            this._hass.callService('persistent_notification', 'create', {
                message: message,
                title: 'Recorder card error'
            });
        } else {
            console.error(message);
        }
    }

    static _refreshAccessToken(auth) {
        if (typeof auth.refreshAccessToken !== 'function') {
            throw new Error('Home Assistant authentication cannot be refreshed');
        }
        VoiceRecorderCard._tokenRefreshes ??= new WeakMap();
        const refreshes = VoiceRecorderCard._tokenRefreshes;
        if (!refreshes.has(auth)) {
            const refresh = Promise.resolve().then(() => auth.refreshAccessToken())
                .finally(() => refreshes.delete(auth));
            refreshes.set(auth, refresh);
        }
        return refreshes.get(auth);
    }

    _showMessage(message) {
        if (this._hass) {
            this._hass.callService('persistent_notification', 'create', {
                message: message,
                title: 'Recorder card prompts'
            });
        } else {
            console.log(message);
        }
    }

    _closeRecorder(recorder) {
        if (!recorder) return;
        if (this.recorder === recorder) {
            this.recorder = null;
            this.recorderInitialized = false;
        }
        try {
            recorder.close();
        } catch (error) {
            console.warn('Failed to close recorder:', error);
        }
    }

    _disposeRecorder() {
        ++this._session;
        this._starting = false;
        this._stopping = false;
        this.isRecording = false;
        this._closeRecorder(this.recorder);
        if (this.recordingTimeout) {
            clearTimeout(this.recordingTimeout);
            this.recordingTimeout = null;
        }
        this.shadowRoot?.querySelector('#recordButton')?.classList.remove('recording');
    }

    connectedCallback() {
        document.addEventListener('visibilitychange', this._onVisibilityChange);
        window.addEventListener('pagehide', this._onPageHide);
    }

    disconnectedCallback() {
        document.removeEventListener('visibilitychange', this._onVisibilityChange);
        window.removeEventListener('pagehide', this._onPageHide);
        this._disposeRecorder();
    }

    set hass(hass) {
        this._hass = hass;
    }
}

console.info(
    `%c  VOICE-RECORDER-CARD  \n%c  VERSION:    V1.0.15  `,
    'color: orchid; font-weight: bold; background: dimgray;',
    'color: orange; font-weight: bold; background: white;'
);

customElements.define('voice-recorder-card', VoiceRecorderCard);

window.customCards = window.customCards || [];
window.customCards.push({
    type: "voice-recorder-card",
    name: "Voice Recorder Card",
    description: "A card to record and upload audio files.",
});



