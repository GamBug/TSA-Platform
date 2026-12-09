# Run of show: lecturer pitch (Wednesday 2026-12-09, 09:00)

The owner presents TSA-Platform to lecturers for ten minutes. This page is all the owner needs in the room: what to
prepare, what is on screen minute by minute, the sentence to say, what to do when a step fails, the questions to expect
and the branch to take when only the laptop works. Backlog card OPS-105,
[phase 6](../../plans/261207-0302-pitch-recovery-and-cleanup/phase-06-pitch-pack-rehearsal-and-close.md), step 2.

Rules for this page:

- Every number said aloud comes from the [evidence page](../../plans/reports/pitch-evidence-261208-1340.md) (written
  2026-12-08 at 13:40) or from the [project state](../agents/PROJECT_STATE.md). Say nothing beyond them. If a lecturer
  asks for a number that is not there, the answer is "em chưa đo" (not measured).
- The sentences to say and the answers to questions are in Vietnamese (owner, 2026-12-08). Headings, stage directions
  and timings stay in English.
- The retained Bank is frozen since Tuesday 18:00. On the admin page, press nothing that writes: no **Publish**, no
  **Publish to live**, no **Fill the biggest gap** or **Fill N batches**, no **Change status or section**.
- How the server runs and how to roll back is in the [public demo runbook](PUBLIC_DEMO_RUNBOOK.md); the admin page is
  described in the [admin page guide](ADMIN_PAGE.md).

## Before the room

### Tuesday evening, after the second rehearsal

1. Prepare the laptop-only copy now, while the local demo is stopped
   ([laptop-only branch](#laptop-only-branch), "Prepare"). Start it once, open a full test and the admin page, stop it.
2. Write a paper card with the numbers of the pitch, in case no screen works: 1.055 câu đang phục vụ; 777 câu trong kho
   đề; 6 đề đầy đủ không lặp; 34/45 khớp, kappa 0,70; 70 câu mới, 70/70 đạt phản biện; 833 câu cũ chưa có lời giải.
3. Charge the laptop and the phone; pack the charger. Test the phone hotspot with the laptop.
4. Put the fallback recording (made Tuesday 17:00-17:40, kept outside the repository) on the laptop's disk, not only in
   a cloud folder, and play its first seconds once.

### Morning check, Wednesday 08:00-08:30

| Time | Do | Expect | If not |
|---|---|---|---|
| 08:00 | `curl -s https://tsa.smartnovi.tech/healthz` | `{"ok":true}` | `ssh vps 'systemctl status tsa-demo --no-pager'`; the service restarts itself within about 25 seconds. If it stays down at 08:30, take the [laptop-only branch](#laptop-only-branch). |
| 08:05 | On the phone: https://tsa.smartnovi.tech/student/, **Bắt đầu luyện tập**, open **Thi thử đầy đủ**, start a full test | the message "Đang chuẩn bị bài thi, có thể mất khoảng 15 giây", then **Bắt đầu bài thi thử** | Wait up to 30 seconds and try once more; then the laptop-only branch. |
| 08:10 | In that test: answer one typed-number, one fill-in and one drag-and-drop question in Math, reload the page, then **Nộp cả bài** | the answers survive the reload; the result shows "Tổng số câu đúng" with a count per section and the source credit | Note what failed; at 08:30 decide live or laptop-only. |
| 08:15 | On the laptop, in the repository: start the admin page (below) | the terminal prints the links; sign-in works | See "Admin page" below. |
| 08:25 | Open the tabs (below) | every tab shows its page | |

The phone check is also the warm start: it is the first full test created that morning.

**Admin page on the laptop.** Check that nothing of yours already holds the port with `ss -ltnp | grep 4180`; if an
old demo of yours still runs, stop it with Ctrl+C in its terminal (never kill a process you did not start). Then:

```sh
DEMO_UNI_SOURCE_CREDIT="Câu hỏi được sưu tầm từ các nguồn công khai trên Internet, sử dụng phi lợi nhuận." npm run demo:uni
```

`npm run demo:uni` refuses to start without that variable (`npm start` sets it and also rebuilds the student app; use
it if the student page is blank). Open http://127.0.0.1:4180/student/?page=admin and sign in as **AdminBao** with
your password. Five wrong passwords lock the address for 15 minutes, so type it once, slowly. Keep this terminal
open until the end of the pitch; Ctrl+C stops it afterwards.

**Tabs to open.**

| Device | Tab | Shows |
|---|---|---|
| Laptop | 1. https://tsa.smartnovi.tech/student/ | the student start page "Luyện tập TSA, không cần đăng ký" (minute 0) |
| Laptop | 2. Admin page, **Coverage** tab | the type-by-level table per section (minute 4) |
| Laptop | 3. Admin page, **AI studio**, the chat "Science · Write 10 new Science questions in 2 passage(s)…" that holds only batch `GPT-SCIENCE-261207-A` (the other Science chat holds B to E), batch card open | the batch card (minutes 5-6) |
| Laptop | 4. `plans/reports/pitch-evidence-261208-1340.md` in the editor's Markdown preview (works offline), zoomed so a table fills the width | the evidence page (minutes 7-8) |
| Laptop | 5. The fallback recording in a video player, paused at 0:00 | only if a live step fails |
| Phone | 6. The full test for the room (below) | minutes 1-3 |

**The full test for the room (08:45-08:50).** On the phone, start a new full test and press **Bắt đầu bài thi thử**.
The Math clock (60 minutes) starts then, which covers a 09:00 start. Use the question grid to find one typed-number,
one fill-in and one drag-and-drop question in Math and write their numbers on the card; leave the test on the first of
them. Do not answer them yet. If the pitch starts after 09:40, start a fresh test.

**Showing the phone.** Decide at the rehearsal how the room sees the phone: mirrored on the projector, or passed to the
nearest lecturer while you narrate. If neither works, do the same steps in laptop tab 1.

## The ten minutes

Timings are from the start of the pitch. Keep the evidence page and the card at hand. When a live step fails twice or
blocks for more than 30 seconds, do not debug in front of the room: take the "If it fails" line and move on.

### 0:00-1:00 The claim

- **On screen:** laptop tab 1, the student start page. Phone in hand.
- **Say:**
  > Em chào thầy cô. Em xin giới thiệu TSA-Platform, một trang luyện thi TSA không chính thức và phi lợi nhuận. Trang
  > không có liên kết nào với Đại học Bách khoa Hà Nội. Trang đang chạy thật tại tsa.smartnovi.tech, phục vụ 1.055 câu
  > hỏi, và đủ để một bạn học sinh làm 6 đề thi thử đầy đủ mà không gặp lại câu nào. Trong mười phút, em xin cho thầy cô
  > xem bài thi trên điện thoại, cách em dùng AI để viết và kiểm tra câu hỏi, các số liệu em đã đo, và cuối cùng là điều
  > em mong thầy cô giúp.
- **If it fails:** the projector shows nothing: say the same sentences without a screen and hold up the phone.

### 1:00-4:00 A guest full test on the phone

**1:00-1:45, the test.**

- **On screen:** the phone, the full test for the room, open on the Math section with its clock.
- **Say:**
  > Học sinh không cần tài khoản: bấm "Bắt đầu luyện tập" là có một phiên khách riêng. Bài thi thử đầy đủ có 100 câu:
  > Toán 40 câu trong 60 phút, Đọc hiểu 20 câu trong 30 phút, Khoa học 40 câu trong 60 phút. Mỗi phần có đồng hồ
  > riêng, và học sinh được quay lại phần còn thời gian.

**1:45-2:30, typed answers.** Go to the typed-number question on the card, type the answer; then the fill-in question.

- **Say:**
  > Ngoài trắc nghiệm, bài thi trộn sáu dạng câu hỏi. Đây là câu điền số: học sinh tự gõ đáp số. Còn đây là câu điền vào
  > chỗ trống. Mỗi câu trả lời được lưu lên máy chủ ngay; tải lại trang thì bài làm vẫn còn.

**2:30-3:15, drag and drop.** Go to the drag-and-drop question and drag one or two items.

- **Say:**
  > Đây là câu kéo thả để ghép cặp. Với điền chỗ trống và kéo thả, học sinh phải đúng tất cả các ô mới được điểm câu đó.

**3:15-4:00, submit and the result.** **Nộp cả bài**, confirm, wait for the result.

- **On screen:** "Tổng số câu đúng", the count per section, the notice that it is not an official score, the source
  credit.
- **Say:**
  > Kết quả là số câu đúng của từng phần và của cả 100 câu; mỗi câu một điểm. Đây không phải điểm TSA chính thức và
  > không quy đổi sang thang điểm của trường. Điểm thấp vì em chỉ làm ba câu.

**If it fails:**

| Symptom | Do | Say |
|---|---|---|
| No network on the phone | Switch the phone to the hotspot; if still nothing, laptop tab 1 | (nothing; keep talking about the test format) |
| The test for the room is gone (tab closed, browser data lost) | Start a new full test; talk during the wait | > Tạo một đề mới hiện mất khoảng 15 giây; đây là điểm em còn phải cải thiện. |
| Dragging does not work on the phone | Show the same question on the laptop (tab 1, a section test) or skip to the result | > Phần kéo thả em xin cho thầy cô xem trên máy tính. |
| "Đang chấm bài thi thử…" for more than 20 seconds | Go on to the admin page; come back to the phone at the end | > Máy chủ đang chấm, em xin quay lại kết quả cuối buổi. |
| A question looks wrong | Note its section and number; do not fix it live | > Em xin ghi lại câu này để sửa sau buổi hôm nay. |
| The live site does not answer | [Laptop-only branch](#laptop-only-branch), or play the phone part of the recording | > Mạng trong phòng đang có vấn đề, em xin chiếu bản ghi màn hình em quay hôm qua trên chính trang này. |

### 4:00-7:00 The admin page on the laptop

**4:00-5:00, the Coverage tab.**

- **On screen:** laptop tab 2. Per section, the table of question type by level: each cell "served / target", red where
  questions are missing; under it, the tests of stock without repeats and the plan of the next batch.
- **Say:**
  > Đây là trang quản trị đầy đủ, chỉ chạy trên máy của em. Tab Coverage cho thấy kho câu hỏi theo dạng câu
  > và theo mức độ khó. Ô màu đỏ là chỗ còn thiếu so với mục tiêu: mỗi phần đủ 6 đề, các dạng câu theo tỷ lệ đặt trước,
  > và dễ, trung bình, khó theo tỷ lệ 4:3:3. Ví dụ, lúc đóng băng nội dung, kho đề Đọc hiểu mới có 11 câu khó trên 140
  > câu, còn Toán chỉ có 28 câu dễ trên 392 câu.
- **If it fails:** the tab stays on "Reading the Bank": open tab 3 first and come back. The admin page does not load at
  all: say the sentence over the evidence page, table 1, and go on with the recording's admin part if it has one.

**5:00-6:00, the batch and its review.**

- **On screen:** laptop tab 3, the card of `GPT-SCIENCE-261207-A`: "new questions · 10 question(s) in 2 passage(s)",
  "10/10 AI-checked · 1 automatic fix round(s)", **Published · 10 question(s)**, and the line "Gap plan (accepted /
  planned)". Open one question: options, key, "Lời giải", the reviewer's line "Reviewer (Antigravity ·
  gemini-4-hydrogen-high…), solved: …".
- **Say:**
  > Mỗi lô 10 câu được lập kế hoạch từ chính những ô còn thiếu này. Lô em chọn là lô Khoa học A: hai bài khoa học với
  > đủ sáu dạng câu. Claude Opus viết câu hỏi; sau đó một mô hình khác, Gemini 4 Hydrogen, tự giải lại từng câu mà không
  > nhìn đáp án, rồi kiểm tra đáp án, dữ kiện và tiếng Việt. Cả 10 câu đều đạt, không còn lỗi ở bước kiểm tra tự động,
  > và không trùng với câu nào đã có trong kho.
- **If it fails:** the chat list is empty or the card does not open: show the evidence page, table 4, and say the same
  sentences.

**6:00-7:00, the difficulty ratings.**

- **On screen:** the same card: "Rated by two raters: 10/10 · HARD 6, MEDIUM 2, EASY 2"; in the open question, the line
  "Difficulty raters: …" with each rater's level and reason.
- **Say:**
  > Mức độ khó do hai mô hình AI chấm độc lập là Claude Sonnet và Gemini 4 Hydrogen; khi hai bên lệch nhau một bậc thì
  > một mô hình thứ ba quyết định. Kế hoạch của lô này là 4 câu dễ, 1 câu trung bình, 5 câu khó; hai bộ chấm đánh giá
  > 2 dễ, 2 trung bình, 6 khó, và kho lưu mức của bộ chấm chứ không phải mức em đặt. Em xin nói thẳng: 70 câu mới do AI
  > viết đều đã qua một bộ phản biện AI độc lập, nhưng em chưa tự đọc hết từng câu.
- **Stage note:** add "Lô này thì em đã đọc kỹ." only if you read the batch on Tuesday (schedule task 6).
- **If it fails:** the ratings line is missing: read the numbers from the evidence page, table 4 (Science A is in the
  [freeze report](../../plans/reports/content-campaign-261208-1318-at-freeze.md#batches): planned 4 / 1 / 5, rated
  2 / 2 / 6).

### 7:00-9:00 The evidence page

**7:00-8:00, stock, tests and the difficulty engine** (tables 1 to 3).

- **On screen:** laptop tab 4, the evidence page, tables 1, 2 and 3.
- **Say:**
  > Trang này ghi mọi con số kèm lệnh đã đo ra nó. Kho đang phục vụ 1.055 câu, trong đó 777 câu nằm trong kho đề mà các
  > bài thi bốc ra; mọi câu đều có mức độ khó do AI ước lượng. Để kiểm tra các mức đó, em so với 45 nhãn mẫu theo kiểu
  > chuyên gia: khớp hoàn toàn 34 trên 45 câu, không có câu nào bị nhầm giữa dễ và khó, hệ số kappa có trọng số là
  > 0,70. Em phải nói rõ: 45 nhãn này cũng do một mô hình AI mạnh hơn gắn, không phải giảng viên, và 45 câu là một mẫu
  > nhỏ.

**8:00-9:00, generation and limits** (tables 4 to 6).

- **On screen:** tables 4 and 6.
- **Say:**
  > Hôm thứ Hai, em chạy 7 lô mới, tổng cộng 70 câu; cả 70 câu đều đạt ở bước phản biện. Những gì chưa làm được, em
  > xin nói thẳng. Đề chưa được chia theo tỷ lệ dễ, trung bình, khó 4:3:3 mà vẫn bốc ngẫu nhiên từ kho. 833 câu cũ chưa
  > có lời giải. Học sinh chỉ dùng tài khoản khách, chưa có đăng nhập. Ngoài ra, tạo một đề đầy đủ mất khoảng 15 giây,
  > và em chưa thử tải với nhiều người dùng cùng lúc trên phiên bản hiện tại.
- **If it fails:** the preview does not render: read the same numbers from the paper card.

### 9:00-10:00 What we ask of the lecturers

- **On screen:** the evidence page, table 6 (Limits), or the student start page.
- **Say:**
  > Điều em mong nhất ở thầy cô là một lượt thẩm định của người thật. Thứ nhất, thầy cô xem giúp em mức độ khó của 45
  > câu mẫu, để biết nhãn của AI lệch với đánh giá của giảng viên đến đâu. Thứ hai, nếu thầy cô có thời gian, xin thầy
  > cô đọc thử một lô 10 câu mới và chỉ ra câu sai hoặc chưa phù hợp. Em không xin sự bảo chứng hay liên kết với nhà
  > trường. Mọi góp ý em sẽ ghi lại và sửa bằng một phiên bản mới của câu hỏi. Em cảm ơn thầy cô đã lắng nghe.
- **Stage note:** the first request is the one the plan names (phase 6, risks). The second is a proposal: keep it or cut
  it at the first rehearsal. Do not promise a date, a number of hours or anything that needs a decision not yet made.
- **If it fails:** nothing to fail; if time ran over, say only the first request and thank them.

## Questions to expect

Built from the lecturer Q&A drill of 2026-12-08 (Antigravity, Gemini 4 Hydrogen, read-only; the file is
`plans/reports/lecturer-qa-drill-261208-1358.md`, not committed) and checked against the evidence page and the project
state on 2026-12-08. Answers that the drill wrote before the release `demo-261208-rc2` were corrected. Answer in two or
three sentences; if the question is not below, say what was measured and what was not.

**1. Các bạn có quyền dùng những câu hỏi này không? Nếu tác giả hoặc nhà trường yêu cầu gỡ thì sao?**

> Các câu cũ được sưu tầm từ các nguồn công khai, dùng phi lợi nhuận, và trang luôn ghi rõ nguồn như vậy; quyền sử
> dụng là do em tự xác nhận vào ngày 11/11/2026, em chưa có ý kiến pháp lý chính thức. 70 câu mới do AI viết và không trùng
> với câu nào đã có trong kho. Hệ thống có thể rút một câu khỏi trang mà không xóa lịch sử, nên câu nào bị yêu cầu gỡ thì em rút được.

Source: evidence page, table 6 (Corpus); [admin page guide](ADMIN_PAGE.md) (state QUARANTINED).

**2. 1.055 câu, nhưng đã phải rút 4 câu Toán vì đáp án sai. Làm sao biết các câu còn lại đúng?**

> Em chưa thể khẳng định: chưa có chuyên gia người thật đọc hết kho. Em đã rút 4 câu Toán có đáp án đáng ngờ; 8 câu
> Toán khác và 170 bản sao không được đề nào bốc ra, nên học sinh không gặp chúng trong bài thi. Câu sai được sửa bằng
> phiên bản mới, không sửa đè, và đó cũng là lý do em xin thầy cô thẩm định.

Source: evidence page, tables 1 and 6.

**3. AI viết rồi AI duyệt, sao tin được?**

> Bên viết và bên phản biện là hai mô hình khác nhau; bên phản biện tự giải lại từng câu mà không nhìn đáp án. Thêm vào
> đó là bước kiểm tra tự động (không còn lỗi), kiểm tra trùng lặp (không có câu trùng) và hai bộ chấm độ khó; cả 70 câu
> đều đạt. Nhưng em chưa tự đọc hết 70 câu, và chưa có giảng viên nào thẩm định, nên đây chính là điều em xin.

Source: evidence page, statement 5 and table 4.

**4. Hôm qua trang còn hiện công thức dạng mã nguồn. Còn bao nhiêu lỗi hiển thị nữa?**

> Lỗi công thức có chữ tiếng Việt bên trong đã được sửa và phát hành ngày 8/12 trong bản `demo-261208-rc2`. Em đã thử
> các câu điền số, điền chỗ trống và kéo thả trên khổ màn hình máy tính và điện thoại bằng bộ kiểm thử trình duyệt, nhưng em chưa rà từng câu trong 1.055 câu,
> nên em không dám nói là hết lỗi. Thầy cô thấy câu nào hiển thị sai, em xin ghi lại để sửa.

Source: [project state](../agents/PROJECT_STATE.md#deployed); evidence page, table 5.

**5. 45 nhãn mẫu do một mô hình Claude gắn, rồi so với các mô hình Claude khác. Có phải tự kiểm chứng vòng tròn không?**

> Đúng là có rủi ro đó, và em ghi rõ trên trang số liệu: nhãn mẫu cùng họ mô hình với bộ chấm A và bộ phân xử, nên độ
> khớp có thể bị thổi phồng. Một mô hình bên ngoài là Jev cũng khớp với 45 nhãn ở mức kappa 0,70, nhưng đó vẫn là AI.
> Vì vậy em mới xin thầy cô xem lại 45 câu này.

Source: evidence page, table 3 and its limits.

**6. Kappa 0,70 trên 45 câu thì có đủ để tin mức độ khó không?**

> Mục tiêu em đặt trước khi đo là kappa từ 0,60 và dưới 5% nhầm giữa dễ và khó; kết quả là 0,70 và không có câu nào bị
> nhầm như vậy. Nhưng 45 câu là mẫu nhỏ, và các mức này chỉ là ước lượng của AI, chưa đo bằng kết quả làm bài thật của
> học sinh. Độ khớp của cặp bộ chấm hiện tại, Claude Sonnet với Gemini 4 Hydrogen, trên 45 câu mẫu thì em chưa đo.

Source: evidence page, table 3 (the pair now in use is not in the table: NOT MEASURED).

**7. TSA thật không tính điểm theo số câu đúng. Hiển thị số câu đúng có làm học sinh hiểu lầm không?**

> Em cố ý chỉ hiển thị số câu đúng, vì em không biết cách quy đổi điểm chính thức và không muốn đoán. Trang kết quả ghi
> rõ đây không phải điểm TSA và không quy đổi sang thang điểm của trường. Học sinh có hiểu đúng điều đó hay không thì em
> chưa kiểm chứng.

Source: evidence page, statement 3; the result screen of the student app.

**8. Đề bốc ngẫu nhiên thì các đề có chênh nhau về độ khó không?**

> Có thể có. Việc chia đề theo tỷ lệ 4:3:3 em chưa xây dựng; nó cần thay đổi cơ sở dữ liệu và một quyết định kiến trúc
> riêng. Kho đề hiện còn mỏng ở Đọc hiểu khó, 11 câu trên 140, và Toán dễ, 28 câu trên 392; độ chênh giữa các đề thì em
> chưa đo.

Source: evidence page, tables 1 and 6.

**9. 833 câu không có lời giải thì học sinh học được gì?**

> Đó là 833 câu cũ, em chưa viết được lời giải. 70 câu mới đều có lời giải. Sau một bài luyện từng phần, học sinh xem
> lại được đáp án và lời giải của các câu có lời giải; bài thi thử đầy đủ thì hiện chỉ cho xem số câu đúng.

Source: evidence page, table 6 (833); the 70 counted on 2026-12-08 in the seven batch files under `.local/ai-studio`;
the review button "Xem lại đáp án và lời giải" of the section test result. Check both on the phone at the rehearsal
before saying them.

**10. Chỉ có tài khoản khách thì học sinh ôn tập lâu dài bằng cách nào?**

> Hiện chưa được: phiên khách gắn với trình duyệt, không có lịch sử qua nhiều thiết bị, và mỗi lần em phát hành bản mới
> thì các bài đang làm của khách bị xóa. Đăng nhập chính thức nằm ngoài phạm vi bản thử nghiệm này.

Source: evidence page, statement "not built"; [runbook](PUBLIC_DEMO_RUNBOOK.md) (a restart clears guest attempts).

**11. Có lộ đáp án không? Một người có thể gom hết đáp án không?**

> Khi bắt đầu bài, máy chủ không gửi đáp án; em đã kiểm tra điều này trên trang thật, và các đường dẫn sửa dữ liệu đều
> trả lỗi 404 trên trang công khai. Nhưng sau khi nộp một bài luyện từng phần, học sinh được xem đáp án của chính các
> câu đó, nên một người kiên trì làm nhiều lượt thì gom được đáp án. Hiện chỉ có giới hạn số phiên khách mới mỗi giờ
> trên một địa chỉ mạng; em chưa có cơ chế chống thu thập dữ liệu nào khác.

Source: evidence page, table 5 (live check); [admin page guide](ADMIN_PAGE.md) (the public admin page is view-only and
behind the owner's password).

**12. Chi phí là bao nhiêu, có bền vững không?**

> Em không gọi API trả phí, ngoại trừ một lần chấm độ khó bên ngoài cho 989 câu, hết 0,05 đô la. Còn lại em dùng các gói
> thuê bao AI cá nhân; khi một gói hết hạn mức thì việc phải dừng hoặc chuyển sang công cụ khác, điều đó đã xảy ra
> trong mấy ngày qua. Chi phí thuê bao và máy chủ hằng tháng em chưa ghi vào hồ sơ; em có thể gửi thầy cô sau.

Source: evidence page, table 3 (Jev cost); [plan](../../plans/261207-0302-pitch-recovery-and-cleanup/plan.md) (usage limits).

**13. Chỉ 6 đề thì học sinh làm hết trong một tuần?**

> Đúng, hiện một học sinh làm được 6 đề đầy đủ không lặp câu; giới hạn nằm ở Khoa học, 245 câu, và đề thứ bảy cần thêm
> 35 câu Khoa học. Kho tăng được bằng các lô 10 câu như lô em vừa cho thầy cô xem, nhưng tốc độ mở rộng thì em chưa đo,
> và nó phụ thuộc vào hạn mức AI cũng như việc kiểm duyệt.

Source: evidence page, tables 2 and 6 (the writing time of the campaign batches is NOT RECORDED).

**14. Cả lớp cùng vào một lúc thì máy chủ có chịu được không?**

> Em chưa biết, vì em chưa thử tải trên phiên bản hiện tại. Với một người dùng, tạo một đề đầy đủ đã mất khoảng 15
> giây, và chỉ mình em vận hành máy chủ. Trước khi giới thiệu cho cả lớp, em cần đo tải và rút ngắn thời gian đó.

Source: evidence page, table 5 ("Not run"); [project state](../agents/PROJECT_STATE.md#known-gaps) (about 15 seconds).

**15. Rốt cuộc các bạn muốn giảng viên làm gì?**

> Em xin một lượt thẩm định của người thật: trước hết là mức độ khó của 45 câu mẫu, và nếu được thì đọc thử một lô 10
> câu mới. Em không xin bảo chứng hay liên kết với nhà trường. Mọi góp ý em sẽ ghi lại và chuyển thành việc cần làm.

Source: phase 6 (risks and step 7).

**Corrected from the drill.** The drill's question 4 said the layout and formula fix was not merged; it was released as
`demo-261208-rc2` on 2026-12-08 at 14:29. The drill's question 9 did not know whether the 70 new questions have
explanations; they do (counted in the batch files).

## Laptop-only branch

Take it when the 08:30 check fails, when the room has no network, or when the live site stops answering during the
pitch. The script is the same; only the addresses change.

### Prepare (Tuesday evening, after the second rehearsal)

Copy the Bank only while no demo runs on it: `npm run demo:uni` stopped and `.local/track-b/postmaster.pid` absent.
From the repository root:

```sh
D=.local/pitch-261207/lecturer-rehearsal
test ! -e .local/track-b/postmaster.pid
cp -a .local/track-b "$D/bank"
cp -a .local/track-b-images "$D/images"
cp -a .local/ai-studio "$D/ai-studio"
cp -a question-inbox "$D/inbox"
```

Never point the rehearsal server at `.local/track-b` itself.

### Run

1. Stop the admin demo of port 4180 (Ctrl+C in its terminal), so one PostgreSQL demo runs at a time.
2. `node .local/pitch-261207/lecturer-rehearsal/serve.mjs` from the repository root (it needs the builds that
   `npm run demo:uni` or `npm start` made). It prints one line with the mode, the stock and the capacity; expect
   `PUBLISHED`, Math 570, Reading 240, Science 245 and 6.
3. Student page: http://127.0.0.1:4467/student/ in a laptop browser window (narrow the window for the phone view).
4. Admin page: http://127.0.0.1:4467/student/?page=admin, **AdminBao** with the one-time password in
   `.local/pitch-261207/lecturer-rehearsal/temporary-password` (written at start, deleted at stop). The Coverage tab
   and the AI studio (with the copied chats) work as on port 4180. This admin page writes only to the copy; still press
   nothing that writes, and never **Publish to live**.
5. Ctrl+C stops it; it closes its PostgreSQL and deletes the password file.

Say once, at the switch:

> Mạng trong phòng đang có vấn đề, nên em xin chạy cùng hệ thống trên máy tính của em, với một bản sao của đúng kho câu
> hỏi đang phục vụ trên trang thật.

### The recording

If the laptop server also fails, play the fallback recording (the same path on the live site, phone and laptop,
recorded on Tuesday) with the sound off and say the same sentences over it, starting from the step that failed.

> Em xin chiếu bản ghi màn hình em quay chiều hôm qua trên chính trang này.

### After the pitch

Stop the rehearsal server if it runs, then delete the four copies in `.local/pitch-261207/lecturer-rehearsal`
(`bank`, `images`, `ai-studio`, `inbox`). Record the lecturers' questions, objections and requests (phase 6,
step 7).
