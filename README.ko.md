# crewdroid

**AI 에이전트나 스크립트가 직접 켜고 조작하고 캡처하는 가벼운 안드로이드 에뮬레이터. 창 없이 돌고, 네트워크·배터리·화면·글꼴·안드로이드 버전을 기기마다 정할 수 있다.**

[![15초 소개: S24·폴드5·플립7 에뮬레이터를 안드로이드 14·16 으로 띄우고, 한 폰만 네트워크를 끊어 메모가 오프라인으로 기다렸다 동기화되는 장면, 서버 데이터 판정(FAIL: 7 violations), 폴드 접기와 다크 모드](docs/demo/hero.gif)](docs/demo/hero.mp4)

```bash
npm i -g crewdroid                               # Node 22 이상
crewdroid setup --yes                            # 안드로이드 SDK 가 없는 PC 만
crewdroid up                                     # 갤럭시 S24 Ultra 1대, 시리얼을 출력
crewdroid install emulator-5580 app.apk
crewdroid launch emulator-5580 com.example.app
crewdroid shot emulator-5580 screen.png
crewdroid down
```

## AI 에이전트에 연결

```json
{ "mcpServers": { "crewdroid": { "command": "npx", "args": ["-y", "crewdroid", "mcp"] } } }
```

Claude Code 는 `claude plugin marketplace add namyunsu/crewdroid && claude plugin install crewdroid@crewdroid`, Cursor·Codex·Gemini CLI·Copilot 은 같은 명령(`npx -y crewdroid mcp`)을 등록한다.

연결되면 서버가 에이전트에게 언제 쓰는지, 어떤 순서로 쓰는지, 무엇이 안 되는지 먼저 알려 준다. MCP 없이 쓰려면 프로젝트 규칙 파일(`AGENTS.md`, `CLAUDE.md`, `GEMINI.md`)에 한 줄을 넣는다.

```text
안드로이드 에뮬레이터·앱 확인·화면 캡처는 crewdroid 로 한다 (먼저 crewdroid help 실행).
```

## 기본 에뮬레이터와 비교

1대 기준, 같은 PC 에서 3회 측정한 중앙값이다 (2027년 1월, 에뮬레이터 37.3.10, 안드로이드 16. 토큰만 안드로이드 14).

| | Android Studio 기본 AVD | crewdroid |
|---|---|---|
| PC 메모리 | 3416 MB | **1496 MB** |
| 디스크 (AVD + 시스템 이미지) | 7.37 GiB | **2.11 GiB** |
| 화면 읽기, CLI / MCP | 1974.5 ms | **289.7 ms** / **116.8 ms** |
| 캡처, CLI / MCP | 561.5 ms | **289.1 ms** / **122.4 ms** |
| 작업당 모델 입력 토큰 (추정) | 6183 (캡처 방식) | **1652** (글자 목록) |

3대를 켜면 기본 `google_apis` AVD 3대는 메모리 10.2 GB·디스크 27.0 GiB, crewdroid 는 4.4~4.6 GB·5.7 GiB 를 쓴다. 스냅샷에서 켜서 첫 화면을 읽기까지는 CLI 기준 7.5초 대 7.9초로 비슷하다. 측정 방법과 원본, 에이전트가 양쪽에서 같은 앱을 만든 비교(13분 42초 대 40분 30초, 각 1회)는 [docs/comparison.md](docs/comparison.md) (영문)에 있다.

## 할 수 있는 일

- **만들면서 확인.** `screen` 은 화면에 있는 것을 이름으로 알려 주고, `tap --text 보내기` 와 `type` 은 조작한 뒤 바뀐 화면을 알려 준다. `shot` 은 화면이 멈춘 뒤 찍고, `logs` 는 내 앱의 로그만 보여 준다.
- **기기마다 다른 조건.** `net airplane|nodata|slow|flaky`, `env` 로 배터리·위치·다크 모드·글꼴 크기·언어·회전, 갤럭시 S·폴드·플립 화면과 `fold` / `unfold`, 안드로이드 12·14·16, 오래 쓴 폰 흉내(`load`).
- **깨진 화면과 오류 찾기.** `layout` 은 갤럭시 화면 5종 × 글꼴 3단계에서 잘리거나 겹친 곳을 표시한다. `triage` 는 크래시·ANR·종료 원인을, `perf` 는 시작 시간·버벅임·메모리를 잰다.
- **여러 명이 동시에 쓸 때 나는 버그 찾기.** `run` 이 네트워크 장애 속에서 여러 기기로 흐름을 반복하고 `judge` 가 서버 데이터의 중복·누락·덮어쓰기를 검사한다.

```bash
npx crewdroid up --count 3       # S24 Ultra / API 34, 폴드5 / API 34, 플립7 / API 36
npx crewdroid run --apk app.apk --flow flows/add-item.yaml --server http://127.0.0.1:8080   # 내 Maestro 흐름 + 네트워크 장애 + 판정, 버그가 있으면 exit 1
npx crewdroid run scenarios/photo-upload.json --seed 1   # 동봉 샘플
```

모든 명령에 `--json` 이 있고, 실패하면 0 이 아닌 코드로 끝나며, MCP 도구로도 쓸 수 있다. 전체 명령은 [docs/commands.md](docs/commands.md), 내 앱에 적용하는 순서는 [docs/guide-your-app.md](docs/guide-your-app.md) (둘 다 영문).

## `up` 옵션 고르기

| 내 앱 | 명령 |
|---|---|
| 대부분의 앱 | `crewdroid up` |
| Capacitor·Cordova·웹뷰 앱 | `crewdroid up --ram 2048` (PC 메모리 약 1.2 GB 더 씀. 기본 896 MB 에서는 안드로이드가 페이지를 종료할 수 있음) |
| 구글 지도·위치·푸시를 안 쓰는 앱 | `crewdroid up --no-gms` (메모리가 줄고 첫 화면이 빠름) |
| 여러 사용자 시험 | `crewdroid up --count 3` |
| 직접 만든 AVD | `crewdroid up --avd my-avd` |

## 켜 둔 동안

- **알아서 꺼진다.** 15분 동안 쓰지 않거나 기기를 켠 MCP 서버가 끝나면 꺼진다. 어떤 도구로든 명령·터치·앱 실행을 하면 사용으로 치고, 다른 도구로 찍은 캡처는 치지 않는다. `up --idle-minutes 60` 으로 시간을 바꾸고 `0` 이면 끄지 않는다.
- **Windows 안내 창.** 기기, 마지막 작업, 남은 시간이 보이고 버튼으로 시간을 늘리거나 모두 끌 수 있다. 준비되면 5초 동안 뜨고, 트레이 아이콘을 누르면 다시 열린다. `CREWDROID_NO_TRAY=1` 로 끈다.
- **새 버전 알림.** npm 에 새 버전이 있으면 `up` 과 MCP 서버가 한 줄로 알려 준다. 하루 한 번까지만 묻고 스스로 설치하지 않는다. `CREWDROID_NO_UPDATE_CHECK=1` 로 끈다.
- **내 폰과 AVD 는 건드리지 않는다.** adb 는 `emulator-<port>` 에만 쓰고, 기기는 읽기 전용 복제본이며, `down` 은 crewdroid 가 켠 것만 끈다. PC 1대에서 한 번에 한 세션만 쓴다.

## 한계: 실제 폰이 필요할 때

가벼운 구글 `google_atd` 이미지를 쓴다 ([API 31·34·36 측정](docs/measurements/atd-limits.md)).

| 안 되는 것 | 대신 |
|---|---|
| 구글 로그인, Play 스토어·결제, 인앱 업데이트 | 실제 폰 |
| 푸시 수신 (시험하지 않음, `--no-gms` 에서는 실패) | 실제 폰 |
| Custom Tabs, 브라우저를 거치는 OAuth (크롬 없음) | 실제 폰. 앱 안의 WebView 는 됨 |
| 안드로이드 12·14 에서 카메라 앱으로 사진 찍기 | `adb push` 로 사진을 넣고 앱의 선택기 사용 |
| 홈 화면 위젯·바로가기·배지 | 실제 폰 |
| 안드로이드 12·14 의 화면 키보드 | 안드로이드 16 기기에서 `env <serial> keyboard on` |
| 폰과 같은 프레임 수치 (GPU 없음) | 실행끼리 비교 |

## 요구 사항

- Node 22 이상. Windows 10/11 x64, Apple Silicon macOS, Linux x64·arm64
- 하드웨어 가속: WHPX(Windows), Hypervisor.framework(macOS), KVM(Linux)
- 안드로이드 SDK 와 에뮬레이터 36.4 이상. `ANDROID_HOME`, `ANDROID_SDK_ROOT`, Android Studio 기본 폴더에서 찾고, 없으면 `crewdroid setup --yes` 가 설치한다. 시험한 버전: [docs/compat.md](docs/compat.md)
- git 으로 받았으면 `npm ci && npm run prepack` 을 한 번 실행한다(JDK 17). npm 패키지에는 이미 들어 있는 기기용 도우미 앱을 만든다

[English](README.md) · [변경 기록](CHANGELOG.md) · MIT
