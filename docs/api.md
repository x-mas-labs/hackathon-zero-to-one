# X-AUNA API 명세

2026-12-27 · main 0291995 기반 리팩터링 브랜치 · 운영 반영 전

[전체 검수 기록](review-refactor.md) · [매칭 DB 이행](review-data.md) · [실시간 처리](review-realtime.md) · [메일 결제](../scripts/mail/README.md)

[게임 진입점](../src/main.tsx)에서 일반 입장과 Google·결제 복귀를 구분한다. 공개 입장은 로그인 없이 가능하다. 아래는 코드에 있는 8개 서버 경로와 주요 Supabase 호출이다. 옛 마을용 경로가 현재 화면에서 노출되거나 외부 결제가 활성화됐다는 뜻은 아니다.

### 1. 실시간 게임

연결 확인은 WebSocket 프로토콜의 ping/pong을 사용한다. 서버가 15초마다 ping을 보내며 두 번 연속 응답을 못 받으면 다음 점검에 종료한다. 브라우저는 자동 응답하므로 게임 JSON에 ping 필드를 추가하지 않는다. 퇴장 확인 응답이 유실되면 원격 노드가 같은 요청에 확인만 다시 보낸다.

[연결 및 제한](../server/sauna.ts) · [채팅과 이동](../server/sauna.ts) · [엽서](../server/sauna-cards.ts)

`wss://xauna.app/api/sauna`에 같은 출처에서 연결한다. 일반 HTTP는 426, 출처 불일치는 403, 접속 한도는 429다. 서버 인스턴스당 96개, IP당 24개 연결을 허용한다. 최대 4,096바이트 텍스트 JSON으로 초당 60프레임을 넘기면 1008로 종료한다. 잘못된 메시지는 응답 없이 무시될 수 있다.

| 입력 | 필드 및 결과 |
|---|---|
| 위치 배열 | `[room,x,z,yaw,shirt,towel,sit,pour]` 뒤에 장신구 두 개, 외형, 식혜·계란 동작 시간을 순서대로 추가한다. 길이는 8·10·11·12·13만 허용한다. 상대에게 `{id,a}`, 이탈 시 `{id,gone:true}`를 전송한다. |
| 방 번호 | -2 혼자, 0~7 주파수방, 8 휴게실, 9 대청·엽서, 10 입장 승인된 옥상 고민방, 11 편백, 12 아이스. 대청은 클라이언트와 집계에서 별도 구분한다. |
| chat / look | channel은 room 또는 global. 방 채팅은 현재 room과 일치해야 한다. 옥상에서는 전체 채팅을 제외한다. text 최대 120자, look은 shirt·towel과 선택 accessories. 5초 5건 초과 시 slow, 중계 실패 시 chatError. |
| bath | op는 list, create(topic·title 1~32자), join(id), members, kick(peer), leave. rooms, joined·seat, roster, 오류를 구분하고 입장 승인 뒤에만 장면을 바꾼다. 10초 만료 시 재연결한다. kick은 removing으로 대기 여부를 표시하고 removed로 완료를 확인한다. |
| egg / cheers | 근처에서 invite(to) → accept 또는 decline(nonce). 유효 시간 10초. 수락 시 start 동작을 맞춘다. |
| report | 수신한 메시지의 ref를 보낸다. 수신 후 5분, 연결별 최근 120건 안에서만 가능하다. 이전 방 원문은 퇴실 시 지운다. 접수한 신고 증거에는 7일 만료를 설정한다. |
| postcard | 정수 request와 32자리 소문자 16진수 key. list는 before·filter로 최대 20건. publish는 topic·mood 0~4, sticker 0~5, message 1~280자. delete·report는 id. 쓰기는 9번 공간에서만 가능하고 응답에 request가 돌아온다. |

[엽서 요청 처리](../public/sauna/postcard-requests.js) · 목록은 12초, 변경은 30초 후 대기를 끝낸다. 연결이 끊어지면 대기 중인 요청을 정리한다. 쓰기 결과가 불명확하면 자동 재전송하지 않고 엽서함에서 먼저 확인한다. 새 소식은 300ms 동안 모으고 이전 페이지를 보거나 읽는 중이면 갱신 버튼을 표시한다. [서버 저장 전환](review-postcards-3.md)은 통신 규격을 유지한다.

```json
{"type":"chat","channel":"room","room":11,"text":"편백방에서 쉬어요"}
```

### 2. 연애 풀이와 추천 이유

[요청 형식](../server/sauna-insight.ts) · [인증과 결과 처리](../server/sauna-insight.ts)

`POST /api/sauna-insight` · Google 로그인 후 Authorization 헤더에 Bearer 세션 토큰, Content-Type은 application/json, 본문 최대 1,024바이트. 세 가지 요청 형식 중 하나를 사용한다. 명시한 필드 외 값을 추가하면 거절된다.

```json
{"topic":"style","facts":{"kind":"reading","stem":3,"season":1,"counts":[0,2,2,1,1]}}
```

- 개인 풀이 주제는 style, affection, comfort, tempo, pattern. stem은 0~9, season은 0~3. counts는 0~8 정수 5개로 합계 6 또는 8이며 일간의 오행이 포함돼야 한다.
- 지난 결과 조회는 `{"topic":"style","replay":true}`. 추천 이유는 `{"topic":"match","candidate":"후보 UUID"}`에서 실제 후보 토큰을 사용한다. 이름과 생년월일 원문은 입력 계약에 없다.
- 성공은 200과 `{"text":"풀이 본문"}`. 400 입력, 401 세션, 403 자격, 404 저장 결과 없음, 405 메서드, 415 형식, 429 제한, 503 외부 의존성·시간 초과를 구분한다. 오류 본문은 공통 안내이므로 상태 코드로 처리한다.
- 서버가 계정과 세션을 확인한 뒤 DB에 생성 권한을 예약한다. 중복 요청은 활성 예약만 기다린다. 예약이 해제되거나 만료되면 503으로 종료한다. RPC 흐름은 claim → finish 또는 release, 기존 요청은 poll, 재열람은 replay다. 서버 처리 한도는 13초, 모델 호출 한도는 8초다.

### 3. 게시판과 랭킹

[게임 요청 모듈](../public/sauna/stories.js)에서 하루 한 줄, 한 줄 고민, 방 게시판이 같은 브라우저 키를 사용한다. 저장소가 차단되면 이 페이지의 메모리에서만 유지한다. 12초 만료 시 쓰기 결과는 불명일 수 있어 다시 보내기 전에 목록을 확인한다. 자동 재전송은 하지 않는다.

같은 방의 조회가 겹치면 서버가 저장소 읽기만 공유한다. 글 숨김, 내 글, 투표와 한 줄 고민의 열람 범위는 요청마다 다시 계산한다. 계란 기록은 플레이어·점수·시간이 같은 동시 제출을 묶는다. 클라이언트 기록은 재미용이며 보상에 사용하지 않는다.

[GET·POST /api/stories](../api/stories.ts) · [작성 규칙](../api/stories.ts)

- x-story-key는 브라우저별 UUID다. x-sauna-room은 0~7, daily, exchange 중 하나다. 생략 시 기존 마을 게시판을 사용한다. GET은 목록, POST는 변경 후 목록을 `{stories:[...]}`로 반환한다.
- 0~7번 방의 GET·POST에 `?view=summary`를 붙이면 목록의 body는 최대 80 유니코드 코드 포인트로 줄이고 comments 대신 사용자에게 보이는 commentCount를 준다. `&detail=<UUID>`를 붙이면 같은 응답의 detail에 해당 글의 전체 본문과 보이는 댓글을 싣는다. 숨김·만료·삭제 시 null, 잘못된 UUID는 쓰기 전에 400을 반환한다. 새 글 작성 성공 시 자동으로 새 글의 detail을 준다. 쿼리 생략 시 기존 전체 응답을 유지하고 daily·exchange에는 요약을 적용하지 않는다.
- 방 게시판 작성 예시는 `{"action":"write","category":"후기","title":"잠깐 쉬었어요","body":"따뜻했어요"}`. 카테고리는 자유게시판 또는 후기, 제목 40자·본문 3,000자 이내다. comment는 id와 body 160자 이내, up·down은 id, remove·report는 id와 선택 commentId를 쓴다.
- daily는 하루 한 줄과 세 자리 문자열 keyNumber가 필요하다. exchange는 한 줄 고민에 타인 한 명만 답할 수 있다. 두 모드 모두 본문 한 줄 80자 이내다. daily에서는 댓글을 받지 않는다.
- POST는 JSON 12,288바이트 이내다. 400 입력, 403 작성 권한, 404 대상, 405 메서드, 409 충돌·정원, 413 크기, 415 형식, 429 제한을 구분한다. 충돌 시 먼저 목록을 갱신한다.

[GET·POST /api/scores?game=egg](../api/scores.ts)

- x-player UUID 필수. POST는 x-score가 210·240·270·300 중 하나이고 x-elapsed는 1,200~3,600,000ms다. 높은 점수, 짧은 시간, 먼저 저장된 기록 순이다. 상위 20개 rows와 개인 최고 기록 mine 또는 null을 돌려준다. 행은 rank, name, score, elapsed, mine이다.
- 400 기록 오류, 405 메서드, 429 제한, 503 저장소 오류. 기존 camp·snow·snow3은 낮은 점수 순 상위 10개 배열이며 해당 서버 인스턴스에만 남는다.

### 4. 매칭과 DB 호출

Supabase 클라이언트의 RPC 이름이다. 게스트 실시간 채팅과 계정에 귀속되는 매칭 대화는 수명과 권한이 다르다.

| 구분 | 입력과 결과 |
|---|---|
| [재회](../src/christmas/pairing.ts) | memory_config로 상태 확인. seal_memory에 answers와 adult·processing·reconnect 동의를 보낸다. memory_letters에서 마스킹된 내 기록 확인. memory_room은 action(read·accept·reject·send), expected, preset을 받는다. 삭제는 owner_id와 sealed_at이 일치하는 내 기록을 대상으로 한다. |
| [썸](../src/SaunaCrush.tsx) | xauna_config로 접수 상태 확인. xauna_register에 mark, old_enough, consent, consent_version을 보낸다. xauna_mark는 read·pause·resume·delete, xauna_room은 read·seen·accept·cancel·send·reject·leave·block·report다. 변경 시 expected와 필요한 content를 붙인다. |
| [미래의 X](../supabase/migrations/20261227020000_xauna_compact.sql) | xauna_future_x(cmd,payload)에서 save는 birth, profile, consent를 받는다. load·pause·resume·delete와 like·pass·block·report·send를 지원한다. 상대 작업에는 token, send에는 body 1~300자가 필요하다. 상호 수락 후 한 쌍당 100줄까지다. |
| 미래의 X 구버전 응답 | 미등록은 null, 일시정지는 profile과 paused, 활성은 people 추가. 후보에는 token·name·word·title·hobbies·liked·relation·element·lines가 있고 내부 점수와 상대의 원본 설문은 제외한다. 상호 수락 전 lines는 null이다. |
| 서버 전용 | xauna_insight는 서비스 역할에서만 호출한다. 일반 브라우저는 위의 HTTP 경로로 요청한다. 서비스 역할 키, 토큰, 웹후크 URL은 예시·로그에 남기지 않는다. |

#### 미래의 X 목록·대화 분리

[마이그레이션](../supabase/migrations/20261227020000_xauna_compact.sql) 적용 후 새 화면은 payload에 `compact: true`를 사용한다. 생략하면 구버전 응답을 유지한다. 응답의 내부 점수와 원본 설문은 공개하지 않는다.

| cmd | payload 예시 | 응답 |
|---|---|---|
| load | `{"compact":true}` | 활성 등록자는 profile, paused, people, next. 대화 상대 30명과 신규 추천 30명을 구분한다. paired는 상호 수락 여부다. 본문은 없다. |
| matches | `{"compact":true,"after":"직전 next UUID"}` | 다음 대화 상대 최대 30명. next가 null이면 끝이다. |
| chat | `{"compact":true,"token":"상대 UUID"}` | total과 최근 10줄의 lines를 시간순으로 반환한다. 각 줄은 mine과 body로 구성된다. |
| send | `{"compact":true,"token":"상대 UUID","body":"반가워요"}` | 상호 수락 상태와 차단 여부를 다시 확인한다. 저장 후 chat과 같은 형태로 응답한다. |

처음 등록할 때는 먼저 소유자의 기존 소개를 조회한다. 신규 저장은 `save` payload에 `createOnly: true`를 보낸다. 프로필이 이미 있으면 DB가 기존 내용을 유지하고 `{"exists":true}`를 반환한다. 다시 `load`해서 기존 소개를 확인한 뒤 사용자가 직접 수정을 선택한 경우만 이 필드를 빼고 저장한다. 이전 DB에서는 이 플래그가 무시되므로 최신 compact 마이그레이션을 먼저 적용한다.

미래의 X 신규 등록 예시다. 현재 저장 계약은 성향·이상형을 각각 0 또는 1로 이루어진 길이 6의 배열로 받는다. 기획상의 추가 응답을 지원하려면 UI와 DB 검증을 함께 변경해야 한다.

```json
{"cmd":"save","payload":{"compact":true,"createOnly":true,"birth":"1995-01-01","consent":true,"profile":{"gender":"여성","younger":2,"older":5,"same":true,"name":"달빛","word":"차분함","title":"촛불","stem":3,"counts":[0,2,2,1,1],"traits":[0,0,0,0,0,0],"ideal":[1,1,1,1,1,1],"hobbies":[1,2]}}}
```

한국 날짜로 만 19세 이상이며 1900년부터 입력 가능하다. 출생 연도는 기존 등록에서 바꿀 수 없다. younger·older는 0~20 또는 999, same은 동갑 허용 여부다. 양쪽 나이 조건과 서로 다른 성별을 적용한다.

### 5. 결제와 기존 서비스 경로

- [POST /api/alert-payment](../api/alert-payment.ts)는 기존 편지 매칭 이메일 알림 전용이다. Bearer와 JSON이 필요하다. order는 owner, sealedAt, language(ko·en·ja) → orderId, clientKey, amount 990. confirm은 owner, orderId, paymentKey, amount 990 → paid 또는 paid=false와 canceled=true. recover는 owner, orderId, amount 990을 받는다. 소유자 확인 후 서버에서 같은 주문을 조회한다. 재승인을 보내지 않는다. 성공 응답은 confirm과 동일하다. 모든 요청에 action이 필요하다. 400 unconfirmed는 승인 여부를 확인해야 한다. 새 주문부터 만들지 않는다. 405·413·415·429도 처리한다. Vite 기본 미들웨어에는 이 경로가 없다.
- [일반 사주 유료 선택지](../public/sauna/fortune.js)는 로컬 모의 흐름이다. 990원 결제를 사주 가격으로 안내하지 않는다.
- [/api/carol?path=](../api/carol.ts)는 기존 모닥불용이다. GET config, GET 방 또는 방/트랙, POST friends·public·random·rehearsal·orders/confirm·orders/cancel, POST 방 ID로 녹음 제출, DELETE 방 ID로 내 트랙 삭제. 소유자 쿠키와 변경 요청의 Origin을 확인한다.
- [WS /api/plaza](../server/plaza.ts)는 기존 마을 아바타, [WS /api/dates](../server/dates.ts)는 기존 만남의 join·카드·승인·대화 흐름이다. 현재 찜질방의 인연 등록은 xauna_future_x를 사용한다.

### 6. 별도 PR의 운영 기능

- [#96 대시보드와 GA4](https://github.com/x-mas-labs/hackathon-zero-to-one/pull/96) · `/?dashboard`에서 `/api/sauna?dashboard`에 연결한다. 첫 메시지와 갱신에 Bearer 토큰을 보내며, 검증된 공용 Google 계정의 유효 세션만 허용한다. 3초마다 at·population·stats를 전송하고 통계 조회 시점과 실시간 접속 시점은 다를 수 있다. 동접은 탭 수, 매칭 성사율은 현재 유효 등록자 중 대화가 열린 고유 인원 비율이다. GA4는 동의한 방문만 집계한다.
- [#97 실시간 운영 알림](https://github.com/x-mas-labs/hackathon-zero-to-one/pull/97) · `/api/sauna?monitor`에 전용 서버 인증값을 첫 메시지로 보내 1회 집계한다. xauna_monitor_counts는 서비스 역할 전용이다. 상시 작업 서버와 GA4 조회 권한이 별도로 필요하다. 이미 main에 있는 PR·배포 알림과 구분한다.
