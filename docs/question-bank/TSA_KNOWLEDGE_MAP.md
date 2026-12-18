# TSA handbook knowledge map

Generated from [`data/knowledge/tsa-knowledge-map.json`](../../data/knowledge/tsa-knowledge-map.json) by `npm run knowledge:doc`; edit the JSON, not this file.

Source: Cẩm nang thi Đánh giá tư duy (ĐHBK Hà Nội, 2024). The handbook is a knowledge framework only (owner decision of 2026-12-18): summaries are in our own words,
page numbers are the printed ones, and a question modelled on a handbook example changes its figures, data and setting.
Each question carries one subtopic code; its topic is the code's first two parts. Codes marked "not a handbook heading" cover
questions the Bank already holds that the handbook does not list separately.

## MATH

### MATH.ALG — Đại số (pp. 11–18)

Chủ đề Đại số bao quát các kiến thức nền tảng từ biểu thức, đa thức, hàm số, phương trình, bất phương trình đến logic mệnh đề, tổ hợp, lượng giác và dãy số. Trong bài thi TSA, nội dung này thường được lồng ghép vào các bài toán thực tiễn đòi hỏi thiết lập mô hình hàm số, phương trình hoặc đếm số trường hợp.

| Subtopic code | Name | Pages | Typical tasks |
| --- | --- | --- | --- |
| `MATH.ALG.EXPRESSIONS_POLYNOMIALS` | Biểu thức đại số, đa thức và hằng đẳng thức | pp. 11–12 | Tìm bậc, hệ số hoặc điều kiện chia hết của đa thức cho trước; Vận dụng hằng đẳng thức để rút gọn biểu thức hoặc tìm cực trị đại số |
| `MATH.ALG.FRACTIONS_RADICALS` | Phân thức đại số và căn thức bậc n | p. 12 | Rút gọn biểu thức chứa phân thức và căn thức bậc hai, bậc ba; Trục căn thức ở mẫu và tìm điều kiện xác định của biểu thức |
| `MATH.ALG.FUNCTIONS_GRAPHS` | Đại cương về hàm số, hàm bậc nhất và bậc hai | pp. 12–13 | Xác định tính chất chẵn lẻ hoặc tương giao đường thẳng qua hệ số góc; Mô hình hóa bài toán chuyển động hoặc tối ưu hóa bằng hàm bậc hai |
| `MATH.ALG.EQUATIONS_SYSTEMS` | Phương trình, hệ phương trình và định lý Viète | pp. 13–14 | Giải hệ phương trình mô tả bài toán cân bằng sản xuất hoặc mạch điện; Tính giá trị biểu thức đối xứng giữa hai nghiệm dựa vào định lý Viète |
| `MATH.ALG.INEQUALITIES_LINEAR_PROG` | Bất đẳng thức, bất phương trình và quy hoạch tuyến tính | pp. 14–15 | Xác định miền nghiệm và tìm giá trị tối ưu của hàm mục tiêu tuyến tính; Giải bất phương trình bậc hai gắn với bài toán giới hạn kích thước thực tế |
| `MATH.ALG.LOGIC_SETS` | Mệnh đề toán học và tập hợp | p. 15 | Phát biểu mệnh đề phủ định hoặc kiểm tra tính đúng sai của mệnh đề chứa lượng từ; Sử dụng biểu đồ Ven để đếm số phần tử trong bài toán phân loại thực tế |
| `MATH.ALG.COMBINATORICS_BINOMIAL` | Quy tắc đếm, tổ hợp và nhị thức Newton | pp. 15–16 | Đếm số cách sắp xếp hoặc lựa chọn đối tượng thỏa mãn điều kiện ràng buộc; Tìm hệ số của một số hạng cụ thể trong khai triển nhị thức Newton |
| `MATH.ALG.TRIG_SEQUENCES` | Hàm số lượng giác, phương trình lượng giác và cấp số | pp. 16–18 | Giải phương trình lượng giác cơ bản gắn với hiện tượng dao động tuần hoàn; Tìm số hạng tổng quát và tổng n số hạng đầu của cấp số cộng, cấp số nhân |
| `MATH.ALG.OTHER` | Nội dung khác của chủ đề | — | — |

### MATH.NUM — Số học (pp. 18–21)

Chủ đề Số học hệ thống hóa tính chất của các tập hợp số từ số tự nhiên, số nguyên đến số thực, cùng phép chia hết, số nguyên tố và quan hệ tỷ lệ. TSA thường kiểm tra nội dung này qua các bài toán đếm ước, chia dư và bài toán thực tế về phần trăm, lãi suất, năng suất.

| Subtopic code | Name | Pages | Typical tasks |
| --- | --- | --- | --- |
| `MATH.NUM.NATURAL_INTEGERS` | Số tự nhiên, số nguyên và quan hệ chia hết | pp. 18–19 | Tìm số ước nguyên hoặc điều kiện chia hết của biểu thức số nguyên; Giải bài toán thực tế liên quan đến số âm dương như lãi lỗ tài chính |
| `MATH.NUM.PRIMES_FACTORIZATION` | Số nguyên tố, hợp số và phân tích thừa số | p. 19 | Phân tích số lớn ra thừa số nguyên tố để đếm số lượng ước dương; Xác định số nguyên tố thỏa mãn điều kiện biểu thức cho trước |
| `MATH.NUM.FRACTIONS_DECIMALS` | Phân số, hỗn số và số thập phân | pp. 19–20 | Tìm điều kiện để một phân số chứa tham số trở thành phân số tối giản; Thực hiện ước lượng và làm tròn kết quả phép tính thập phân |
| `MATH.NUM.RATIONAL_REAL` | Số hữu tỷ, số vô tỷ và tập hợp số thực | p. 20 | So sánh giá trị của các số thực chứa căn thức và biểu diễn trên trục số; Giải quyết bài toán thực tiễn sử dụng các phép toán trên tập số hữu tỷ |
| `MATH.NUM.RATIOS_PROPORTIONS` | Tỷ số, phần trăm, tỷ lệ thức và đại lượng tỷ lệ | pp. 20–21 | Tính lãi suất tín dụng, tỷ lệ bản đồ hoặc thành phần phần trăm hỗn hợp; Áp dụng dãy tỷ số bằng nhau để giải bài toán năng suất lao động |
| `MATH.NUM.OTHER` | Nội dung khác của chủ đề | — | — |

### MATH.CALC — Giải tích (pp. 21–25)

Chủ đề Giải tích bao gồm giới hạn, tính liên tục, đạo hàm và ứng dụng khảo sát hàm số, hàm mũ, lôgarit và tích phân. Trong bài thi TSA, kiến thức giải tích được đánh giá qua khả năng đọc bảng biến thiên, tìm tốc độ thay đổi tức thời, tối ưu hóa và tính diện tích, thể tích.

| Subtopic code | Name | Pages | Typical tasks |
| --- | --- | --- | --- |
| `MATH.CALC.LIMITS_CONTINUITY` | Giới hạn dãy số, giới hạn hàm số và tính liên tục | pp. 21–22 | Tính giới hạn hàm số để xác định giá trị tiệm cận của mô hình dân số; Tìm tham số để hàm số cho theo từng khoảng liên tục tại một điểm |
| `MATH.CALC.DERIVATIVES` | Đạo hàm, quy tắc tính và đạo hàm cấp hai | pp. 22–23 | Viết phương trình tiếp tuyến của đồ thị hàm số thỏa mãn điều kiện góc; Tính vận tốc và gia tốc tức thời của chuyển động từ phương trình quãng đường |
| `MATH.CALC.MONOTONICITY_EXTREMA` | Tính đơn điệu, cực trị và giá trị lớn nhất, nhỏ nhất | pp. 23–24 | Xác định khoảng đồng biến hoặc số điểm cực trị từ bảng xét dấu đạo hàm; Tìm giá trị lớn nhất, nhỏ nhất của hàm số trong bài toán tối ưu chi phí |
| `MATH.CALC.GRAPH_INVESTIGATION` | Khảo sát hàm số, tiệm cận và tương giao đồ thị | p. 24 | Xác định số lượng đường tiệm cận đứng và ngang từ bảng biến thiên; Biện luận số nghiệm phương trình dựa vào tương giao hai đồ thị |
| `MATH.CALC.EXP_LOG` | Lũy thừa, hàm số mũ và hàm số lôgarit | pp. 24–25 | Biến đổi biểu thức lôgarit và giải phương trình mũ cơ bản; Mô hình hóa bài toán tăng trưởng dân số hoặc lãi kép theo thời gian |
| `MATH.CALC.INTEGRALS` | Nguyên hàm, tích phân và ứng dụng hình học | p. 25 | Tính tích phân xác định để tìm quãng đường từ đồ thị vận tốc; Tính diện tích hình phẳng giới hạn bởi các đường cong hoặc thể tích khối tròn xoay |
| `MATH.CALC.OTHER` | Nội dung khác của chủ đề | — | — |

### MATH.GEO — Hình học và đo lường (pp. 26–29)

Chủ đề Hình học và đo lường kết hợp giữa hình học phẳng, phương pháp tọa độ trong mặt phẳng, hình học không gian cổ điển, khối tròn xoay và tọa độ Oxyz. Các câu hỏi TSA chú trọng khả năng trực quan hóa không gian, tính toán góc, khoảng cách, thể tích và vận dụng vào bối cảnh thực tế.

| Subtopic code | Name | Pages | Typical tasks |
| --- | --- | --- | --- |
| `MATH.GEO.PLANE_GEOMETRY` | Hình học phẳng và hệ thức lượng trong tam giác | p. 26 | Tính độ dài cạnh, góc hoặc diện tích tam giác bằng hệ thức lượng; Giải bài toán đo đạc khoảng cách thực tế bằng tam giác đồng dạng |
| `MATH.GEO.COORDINATE_2D` | Vectơ và tọa độ trong mặt phẳng Oxy | pp. 26–27 | Lập phương trình đường thẳng hoặc đường tròn thỏa mãn điều kiện tiếp xúc; Xác định tiêu điểm và tâm sai của elip, hypebol, parabol từ phương trình chính tắc |
| `MATH.GEO.PARALLEL_SPACE` | Quan hệ song song trong không gian | p. 27 | Xác định giao tuyến của hai mặt phẳng hoặc thiết diện hình chóp; Vận dụng định lý Thales trong không gian để tính tỷ số đoạn thẳng |
| `MATH.GEO.PERPENDICULAR_SPACE` | Quan hệ vuông góc, góc và khoảng cách trong không gian | p. 28 | Tính góc nhị diện hoặc góc giữa đường thẳng và mặt phẳng trong hình chóp; Tính khoảng cách từ một điểm đến mặt phẳng hoặc thể tích khối lăng trụ |
| `MATH.GEO.SOLIDS_REVOLUTION` | Khối đa diện và các khối tròn xoay | p. 28 | Tính diện tích xung quanh và thể tích của vật thể ghép từ hình trụ và hình nón; Giải bài toán thực tế về dung tích bình chứa hoặc thiết diện mặt cầu |
| `MATH.GEO.COORDINATE_3D` | Vectơ và phương pháp tọa độ Oxyz | pp. 28–29 | Viết phương trình mặt phẳng đi qua điểm và nhận vectơ pháp tuyến cho trước; Tính khoảng cách và góc trong không gian thông qua tọa độ Oxyz |
| `MATH.GEO.OTHER` | Nội dung khác của chủ đề | — | — |

### MATH.STAT — Xác suất và thống kê (pp. 29–31)

Chủ đề Xác suất và thống kê trang bị kỹ năng xử lý số gần đúng, phân tích dữ liệu thống kê không ghép nhóm hoặc ghép nhóm, cùng các quy tắc tính xác suất cổ điển và xác suất có điều kiện. TSA khai thác mạnh khả năng đọc bảng, biểu đồ và tính xác suất trong tình huống đời sống.

| Subtopic code | Name | Pages | Typical tasks |
| --- | --- | --- | --- |
| `MATH.STAT.APPROXIMATION_ERRORS` | Số gần đúng, quy tròn và sai số | pp. 29–30 | Tìm số quy tròn của kết quả đo đạc đến hàng phần mười hoặc phần trăm; Đánh giá độ chính xác phép đo qua sai số tương đối |
| `MATH.STAT.UNGROUPED_STATS` | Số đặc trưng của mẫu số liệu không ghép nhóm | p. 30 | Tính trung vị, tứ phân vị và độ lệch chuẩn từ dãy số liệu thô; So sánh mức độ ổn định giữa hai tập dữ liệu dựa trên độ lệch chuẩn |
| `MATH.STAT.GROUPED_STATS` | Số đặc trưng của mẫu số liệu ghép nhóm | p. 30 | Xác định nhóm chứa tứ phân vị thứ nhất và tính khoảng tứ phân vị; Ước lượng giá trị trung bình và phương sai từ bảng số liệu ghép nhóm |
| `MATH.STAT.DATA_CHARTS_PROB_BASICS` | Biểu diễn dữ liệu và xác suất cổ điển | pp. 30–31 | Trích xuất tần số, tần suất từ biểu đồ cột hoặc bảng thống kê; Xác định không gian mẫu và mô tả biến cố đối của một phép thử |
| `MATH.STAT.PROB_RULES_BAYES` | Quy tắc tính xác suất và công thức Bayes | p. 31 | Tính xác suất biến cố hợp hoặc biến cố giao bằng quy tắc cộng, nhân; Vận dụng sơ đồ hình cây và công thức Bayes để tính xác suất có điều kiện |
| `MATH.STAT.OTHER` | Nội dung khác của chủ đề | — | — |

### MATH thinking skills

| Skill code | Name | Pages |
| --- | --- | --- |
| `MATH.SKILL.QUANTITATIVE_CALCULATION` | Tư duy định lượng và tính toán | p. 7 |
| `MATH.SKILL.MATHEMATICAL_MODELING` | Mô hình hóa tình huống thực tế | p. 7 |
| `MATH.SKILL.LOGICAL_REASONING` | Lập luận và suy diễn toán học | p. 7 |
| `MATH.SKILL.INTERPRETATION_DECISION` | Diễn giải kết quả và lựa chọn thuật toán | p. 7 |

## READING

### READING.PRESS — Văn bản báo chí (pp. 138–176)

Thể loại văn bản báo chí cung cấp thông tin thời sự, phân tích các vấn đề kinh tế, xã hội, môi trường hoặc kiến trúc đương đại với ngôn ngữ cô đọng, khách quan. Trong bài thi TSA, thí sinh cần nắm bắt nhanh số liệu, nguyên nhân, giải pháp và quan điểm của tác giả hoặc các bên được trích dẫn.

| Subtopic code | Name | Pages | Typical tasks |
| --- | --- | --- | --- |
| `READING.PRESS.SOCIO_ECONOMICS` | Kinh tế, chuỗi cung ứng và an ninh lương thực | pp. 157–161 | Tóm tắt nguyên nhân và biện pháp khắc phục được nêu trong bài báo; Đối chiếu số liệu dự báo theo các mốc thời gian khác nhau |
| `READING.PRESS.URBAN_HERITAGE` | Kiến trúc, đô thị và bảo tồn di sản | pp. 173–176 | Xác định quan điểm của bài viết về vai trò của di sản kiến trúc; Tìm cụm từ chính xác trong bài mô tả sự kết nối quá khứ và hiện tại |
| `READING.PRESS.ENVIRONMENT_SOCIETY` | Môi trường, biến đổi khí hậu và đời sống xã hội | pp. 144–158 | Phân biệt giữa sự kiện thực tế được báo cáo và nhận định dự báo; Suy luận tác động của một chính sách mới đối với vấn đề xã hội nêu trong bài |
| `READING.PRESS.OTHER` | Nội dung khác của chủ đề | — | — |

### READING.SCITECH — Văn bản khoa học kỹ thuật, công nghệ (pp. 142–180)

Văn bản khoa học kỹ thuật và công nghệ chủ yếu ở dạng khoa học phổ cập, trình bày khái niệm, cơ chế hoạt động, quy trình nghiên cứu hoặc ứng dụng công nghệ mới bằng ngôn ngữ chính xác, trung lập. TSA kiểm tra khả năng theo dõi lập luận nhân quả, giải mã thuật ngữ chuyên môn qua ngữ cảnh và đánh giá bằng chứng thực nghiệm.

| Subtopic code | Name | Pages | Typical tasks |
| --- | --- | --- | --- |
| `READING.SCITECH.AI_MEDICINE` | Trí tuệ nhân tạo và công nghệ y sinh | pp. 177–180 | Xác định lợi ích và thách thức khi đưa công nghệ mới vào thực hành lâm sàng; Giải thích lý do cần sự phối hợp giữa kỹ sư công nghệ và chuyên gia y tế |
| `READING.SCITECH.INNOVATION_TECH` | Đổi mới sáng tạo và tư duy thiết kế | pp. 142–143 | Nhận diện các bước cơ bản của quy trình tư duy thiết kế được mô tả; Đánh giá vai trò của dẫn chứng khảo sát đối với luận điểm chính của đoạn |
| `READING.SCITECH.NATURAL_TECH_SCIENCE` | Khoa học phổ cập và kỹ thuật ứng dụng | pp. 143–167 | Xác định mối quan hệ nhân quả giữa cơ chế khoa học và hiện tượng quan sát; Tìm chi tiết minh họa cho giả thuyết nghiên cứu được trình bày |
| `READING.SCITECH.OTHER` | Nội dung khác của chủ đề | — | — |

### READING.SOCSCI — Văn bản khoa học xã hội (pp. 144–184)

Văn bản khoa học xã hội tập trung vào các vấn đề văn hóa, lịch sử, tâm lý học và hành vi cộng đồng với lập luận phân tích đa chiều. Câu hỏi TSA thường yêu cầu thí sinh nhận diện thuộc tính của đối tượng nghiên cứu, phân tích chức năng đoạn văn và tổng hợp thông điệp bảo tồn hoặc phát triển.

| Subtopic code | Name | Pages | Typical tasks |
| --- | --- | --- | --- |
| `READING.SOCSCI.CULTURE_FOLKLORE` | Văn hóa dân gian và bản sắc cộng đồng | pp. 181–184 | Phân biệt các thuộc tính của văn hóa dân gian so với văn hóa bác học; Xác định mục đích chính của bài viết về bảo tồn di sản văn hóa |
| `READING.SOCSCI.PSYCHOLOGY_BEHAVIOR` | Tâm lý học và tương tác xã hội | pp. 144–149 | Rút ra ý chính của đoạn văn dựa trên kết hợp câu chủ đề và ví dụ thí nghiệm; Giải thích chức năng của một trích dẫn chuyên gia trong việc chứng minh luận điểm |
| `READING.SOCSCI.OTHER` | Nội dung khác của chủ đề | — | — |

### READING.LIT — Văn bản văn học (pp. 140–188)

Văn bản văn học gồm đoạn trích truyện ngắn, tiểu thuyết, ký hoặc tản văn giàu tính biểu cảm, sử dụng linh hoạt các biện pháp tu từ và cấu trúc tự sự. Phần thi TSA đánh giá khả năng cảm thụ ngữ cảnh, hiểu diễn biến tâm lý nhân vật, nhận diện nghệ thuật ngôn từ và tránh suy diễn cảm tính ngoài văn bản.

| Subtopic code | Name | Pages | Typical tasks |
| --- | --- | --- | --- |
| `READING.LIT.PROSE_REALISM` | Truyện ngắn, tiểu thuyết và tự sự hiện thực | pp. 140–172 | Xác định sự thay đổi thái độ hoặc nhận thức của nhân vật qua sự việc cụ thể; Phân tích tác dụng biểu đạt của biện pháp ẩn dụ, hoán dụ hoặc so sánh |
| `READING.LIT.NATURE_ECOLOGY_PROSE` | Tản văn và ký sự về thiên nhiên, con người | pp. 185–188 | Nhận biết nguyên nhân gây ngạc nhiên hoặc trăn trở của người kể chuyện; Điền từ ngữ chính xác từ đoạn trích để hoàn thành nhận định về nội dung |
| `READING.LIT.OTHER` | Nội dung khác của chủ đề | — | — |

### READING thinking skills

| Skill code | Name | Pages |
| --- | --- | --- |
| `READING.SKILL.MAIN_IDEA` | Xác định ý chính và tóm tắt | pp. 148–150 |
| `READING.SKILL.SUPPORTING_DETAILS` | Định vị và phân tích chi tiết | pp. 148–151 |
| `READING.SKILL.VOCAB_IN_CONTEXT` | Hiểu từ vựng trong ngữ cảnh | p. 148 |
| `READING.SKILL.PURPOSE_STRUCTURE` | Phân tích mục đích, lập luận và cấu trúc | pp. 148–149 |
| `READING.SKILL.INFERENCE` | Suy luận logic từ văn bản | pp. 148–156 |
| `READING.SKILL.INTEGRATE_EVALUATE` | Tích hợp thông tin và đánh giá bằng chứng | p. 148 |

## SCIENCE

### SCIENCE.PHYS — Vật lý (pp. 215–250)

Chủ đề Vật lý tổng hợp kiến thức nền tảng từ phép đo sai số, cơ học, điện từ, dao động sóng, quang học, nhiệt học, vật lý hạt nhân, lượng tử cùng các hiện tượng Trái Đất và thiên văn học. Trong TSA, thí sinh không chỉ nhớ công thức mà cần phân tích mô hình thực nghiệm, bảng số liệu và quy luật tự nhiên.

| Subtopic code | Name | Pages | Typical tasks |
| --- | --- | --- | --- |
| `SCIENCE.PHYS.MEASUREMENT_ERRORS` | Phép đo, sai số và chữ số có nghĩa | pp. 215–219 | Tính sai số tuyệt đối, sai số tương đối của phép đo gián tiếp qua công thức; Làm tròn kết quả tính toán theo đúng quy tắc chữ số có nghĩa |
| `SCIENCE.PHYS.MECHANICS` | Cơ học và các định luật bảo toàn | pp. 220–229 | Phân tích chuyển động ném hoặc rơi tự do thông qua phương trình tọa độ; Vận dụng định luật bảo toàn động lượng và cơ năng giải bài toán va chạm |
| `SCIENCE.PHYS.ELECTRICITY_MAGNETISM` | Điện học và từ trường | pp. 229–240 | Tính cường độ dòng điện, công suất tỏa nhiệt và hiệu suất nguồn điện; Xác định chiều lực từ và suất điện động cảm ứng trong máy phát, máy biến áp |
| `SCIENCE.PHYS.OSCILLATIONS_WAVES` | Dao động và sóng | pp. 241–242 | Đọc đồ thị dao động điều hòa để xác định chu kỳ, biên độ và pha ban đầu; Liên hệ bước sóng, tần số và tốc độ truyền sóng trong các môi trường |
| `SCIENCE.PHYS.OPTICS` | Quang hình học và quang sóng | pp. 243–244 | Xác định góc khúc xạ hoặc vị trí ảnh tạo bởi thấu kính hội tụ, phân kỳ; Giải thích hiện tượng tán sắc qua lăng kính và vân giao thoa ánh sáng |
| `SCIENCE.PHYS.THERMODYNAMICS` | Vật lý nhiệt và nhiệt động lực học | pp. 245–247 | Tính nhiệt lượng cần thiết để làm nóng chảy hoặc hóa hơi hoàn toàn vật chất; Vận dụng thuyết động học phân tử liên hệ áp suất khí với động năng trung bình |
| `SCIENCE.PHYS.NUCLEAR_QUANTUM` | Vật lý hạt nhân và lượng tử ánh sáng | pp. 247–250 | Tính độ phóng xạ hoặc khối lượng chất còn lại sau nhiều chu kỳ bán rã; Xác định giới hạn quang điện và bước sóng phát xạ theo mức năng lượng Bohr |
| `SCIENCE.PHYS.EARTH_SPACE` | Khoa học Trái Đất và thiên văn học | pp. 295–302 | Giải thích sự thay đổi góc chiếu sáng Mặt Trời và chu kỳ mùa trên Trái Đất; Phân tích biểu đồ độ sáng sao biến quang để ước lượng chu kỳ và khoảng cách |
| `SCIENCE.PHYS.OTHER` | Nội dung khác của chủ đề | — | — |

### SCIENCE.CHEM — Hóa học (pp. 251–278)

Chủ đề Hóa học bao quát Hóa học đại cương, Hóa học vô cơ và Hóa học hữu cơ ở bậc phổ thông. TSA kiểm tra khả năng đọc cấu trúc phân tử, phân tích sơ đồ phản ứng, cân bằng hóa học, pin điện và giải thích tính chất vật liệu qua dữ kiện thí nghiệm.

| Subtopic code | Name | Pages | Typical tasks |
| --- | --- | --- | --- |
| `SCIENCE.CHEM.ATOMIC_PERIODIC` | Cấu tạo nguyên tử và bảng tuần hoàn | pp. 251–253 | Viết cấu hình electron để xác định vị trí nguyên tố và tính chất đặc trưng; Tính bán kính nguyên tử dựa vào thể tích mol và độ đặc khít tinh thể |
| `SCIENCE.CHEM.BONDING_THERMO` | Liên kết hóa học và năng lượng phản ứng | pp. 253–256 | Dự đoán nhiệt độ sôi của các chất dựa vào liên kết hydrogen và khối lượng phân tử; Tính enthalpy chuẩn của phản ứng từ năng lượng liên kết hoặc nhiệt tạo thành |
| `SCIENCE.CHEM.KINETICS_EQUILIBRIUM` | Tốc độ phản ứng, cân bằng hóa học và dung dịch | pp. 256–258 | Dự đoán chiều chuyển dịch cân bằng khi thay đổi áp suất hoặc nhiệt độ; Xác định cặp acid-base liên hợp và đánh giá môi trường dung dịch |
| `SCIENCE.CHEM.ELECTROCHEM_METALS` | Pin điện, điện phân và đại cương kim loại | pp. 258–263 | Tính sức điện động chuẩn của pin điện hóa từ thế điện cực các cặp oxi hóa-khử; Giải thích sự ăn mòn điện hóa và hiện tượng đổi màu của phức chất |
| `SCIENCE.CHEM.NONMETALS` | Hợp chất phi kim phổ biến | pp. 264–267 | Phân tích tác động của hiện tượng phú dưỡng nguồn nước từ hợp chất dinh dưỡng; So sánh tính oxi hóa của các đơn chất halogen và quy trình sản xuất acid |
| `SCIENCE.CHEM.HYDROCARBONS_OXYGENATES` | Hydrocarbon và dẫn xuất chứa oxy | pp. 268–275 | Nhận diện phản ứng đặc trưng phân biệt alcohol, aldehyde và carboxylic acid; Xác định sản phẩm thủy phân ester hoặc chất béo trong môi trường kiềm |
| `SCIENCE.CHEM.BIOMOLECULES_POLYMERS` | Carbohydrate, hợp chất chứa nitrogen và polymer | pp. 275–279 | Phân biệt các loại carbohydrate dựa vào phản ứng tráng bạc và thủy phân; Xác định mắt xích và phương pháp trùng hợp hoặc trùng ngưng tạo polymer |
| `SCIENCE.CHEM.OTHER` | Nội dung khác của chủ đề | — | — |

### SCIENCE.BIO — Sinh học (pp. 279–288)

Chủ đề Sinh học tập trung vào sinh học tế bào, chuyển hóa năng lượng, chu kỳ phân bào, miễn dịch, di truyền học phân tử và vi sinh vật học. Các câu hỏi TSA thường đặt kiến thức sinh học trong bối cảnh thực nghiệm y sinh, lên men hoặc phân tích đồ thị sinh trưởng quần thể.

| Subtopic code | Name | Pages | Typical tasks |
| --- | --- | --- | --- |
| `SCIENCE.BIO.CELL_STRUCTURE` | Thành phần hóa học và cấu trúc tế bào | pp. 279–280 | So sánh đặc điểm cấu trúc màng nhân và bào quan ở tế bào nhân sơ, nhân thực; Giải thích vai trò dung môi và xúc tác sinh học trong hoạt động tế bào |
| `SCIENCE.BIO.METABOLISM_SIGNALING` | Trao đổi chất, năng lượng và truyền tin tế bào | p. 281 | Phân biệt quá trình tổng hợp tiêu hao năng lượng với phân giải sinh năng lượng; Theo dõi đường đi của tín hiệu từ môi trường ngoài vào đáp ứng bên trong tế bào |
| `SCIENCE.BIO.CELL_CYCLE_TECH` | Chu kỳ tế bào, nguyên phân và công nghệ tế bào | p. 282 | Xác định trạng thái nhiễm sắc thể ở từng kỳ của quá trình nguyên phân; Giải thích hậu quả khi hệ thống kiểm soát chu kỳ tế bào mất chức năng |
| `SCIENCE.BIO.VIRUS_IMMUNITY` | Virus học và hệ thống miễn dịch | pp. 283–284 | Giải thích lý do thuốc kháng sinh không tiêu diệt được virus; Mô tả cơ chế tạo tế bào nhớ của vaccine trong phòng ngừa bệnh truyền nhiễm |
| `SCIENCE.BIO.MOLECULAR_GENETICS` | Sinh học phân tử và kỹ thuật PCR | pp. 284–286 | Xác định trình tự mạch bổ sung hoặc chuỗi polypeptide từ mạch khuôn DNA; Mô tả các bước nhiệt độ và vai trò enzyme trong kỹ thuật khuếch đại gen PCR |
| `SCIENCE.BIO.MICROBIOLOGY` | Vi sinh vật học và các yếu tố ảnh hưởng | pp. 286–288 | Phân tích tác động của điều chỉnh pH hoặc sấy khô đến ức chế vi sinh vật; Đọc biểu đồ sinh trưởng của quần thể vi sinh vật trong môi trường nuôi cấy |
| `SCIENCE.BIO.HEREDITY_POPULATION` | Di truyền học Mendel và di truyền quần thể | — | Tính tỉ lệ kiểu gene, kiểu hình đời con từ phép lai cho trước; Tính tần số allele và xác suất sinh con mang tính trạng trong quần thể |
| `SCIENCE.BIO.ECOLOGY_EVOLUTION` | Sinh thái học và tiến hóa | — | Phân tích lưới thức ăn hoặc tháp sinh thái từ số liệu; Giải thích sự thay đổi tần số kiểu hình dưới tác động của chọn lọc |
| `SCIENCE.BIO.OTHER` | Nội dung khác của chủ đề | — | — |

### SCIENCE thinking skills

| Skill code | Name | Pages |
| --- | --- | --- |
| `SCIENCE.SKILL.DIMENSIONS_ERRORS_SIGFIGS` | Thứ nguyên, sai số và chữ số có nghĩa | pp. 330–332 |
| `SCIENCE.SKILL.BASIC_TABLES_GRAPHS` | Nhận biết thông tin bảng số liệu và đồ thị | pp. 333–337 |
| `SCIENCE.SKILL.READING_SCIENTIFIC_TEXT` | Phân tích thông tin bài đọc khoa học | pp. 338–343 |
| `SCIENCE.SKILL.UNIT_CONVERSION_CALC` | Phân tích dữ kiện và quy đổi đơn vị | pp. 344–350 |
| `SCIENCE.SKILL.COMPLEX_DATA_ANALYSIS` | Phân tích chuyên sâu bảng và đồ thị | pp. 351–358 |
| `SCIENCE.SKILL.CHEMICAL_SCHEMES` | Phân tích sơ đồ phản ứng hóa học | pp. 359–361 |
| `SCIENCE.SKILL.PRINCIPLES_ARGUMENTS` | Phân tích nguyên lý và luận điểm khoa học | pp. 362–365 |
| `SCIENCE.SKILL.EXPERIMENT_ANALYSIS` | Phân tích thiết kế và quy trình thí nghiệm | pp. 366–371 |
| `SCIENCE.SKILL.SCIENTIFIC_LAWS` | Vận dụng nguyên lý khoa học | pp. 372–373 |
| `SCIENCE.SKILL.REPRESENT_EXPERIMENTAL_DATA` | Biểu diễn kết quả thực nghiệm | pp. 374–375 |
