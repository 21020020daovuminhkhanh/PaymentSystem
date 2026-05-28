# Hệ thống Thanh toán sử dụng Event-Driven Architecture

## Giới thiệu

Đây là hệ thống xử lý thanh toán được xây dựng theo mô hình **Event-Driven Architecture (EDA)** sử dụng RabbitMQ để giao tiếp bất đồng bộ giữa các service.

Hệ thống minh họa:

* xử lý thanh toán bất đồng bộ
* giao tiếp qua sự kiện
* tách rời các service
* retry khi xảy ra lỗi
* cô lập lỗi giữa các service
* theo dõi vòng đời sự kiện

---

# Công nghệ sử dụng

* NodeJS
* ReactJS
* PostgreSQL
* RabbitMQ
* Docker Compose

---

# Kiến trúc hệ thống

Các thành phần chính:

* Payment Service
* Order Service
* Notification Service
* Audit Service
* Analytics Service
* RabbitMQ
* PostgreSQL
* Frontend ReactJS

Mô hình kiến trúc:

* Event-Driven Architecture
* Asynchronous Processing
* Publish/Subscribe Messaging

---

# Yêu cầu trước khi cài đặt

Cần cài đặt:

* Docker Desktop
* Docker Compose
* Git

Kiểm tra:

```bash id="6jlwmf"
docker --version
docker compose version
```

---

# Clone project

```bash id="jlwmjk"
git clone <repository-url>
cd payment
```

---

# Cấu hình môi trường

## Notification Service

Tạo file `.env`:

```env id="jlwmmz"
EMAIL_USER=your_email@gmail.com
EMAIL_PASS=your_app_password
```

Nếu không cấu hình email, hệ thống vẫn chạy ở chế độ demo.

---

# Khởi động hệ thống

Chạy lệnh:

```bash id="jlwmp7"
docker compose up --build
```

Lần chạy đầu tiên có thể mất vài phút.

---

# Các địa chỉ truy cập

## Frontend

```text id="jlwms9"
http://localhost:3000
```

---

## RabbitMQ Management UI

```text id="jlwmus"
http://localhost:15672
```

Thông tin đăng nhập:

```text id="jlwmxi"
Username: guest
Password: guest
```

---

## pgAdmin

```text id="jlwn08"
http://localhost:5050
```

---

# Tài khoản demo

## Admin

```text id="jlwn2q"
Email: admin@example.com
Password: admin123
```

---

## Buyer

```text id="jlwn5n"
Email: buyer@example.com
Password: buyer123
```

---

# Luồng xử lý thanh toán

1. Người dùng tạo đơn hàng
2. Frontend gọi Payment Service
3. Payment Service tạo payment với trạng thái `PENDING`
4. Payment Service publish sự kiện `PaymentCreated`
5. RabbitMQ phân phối sự kiện tới các consumer
6. Payment Processor cập nhật:

   * `PROCESSING`
   * `SUCCESS` hoặc `FAILED`
7. Frontend polling trạng thái payment bất đồng bộ

---

# RabbitMQ Routing

## Exchange

```text id="jlwn8y"
payment.events
```

---

## Routing Key

```text id="jlwnbf"
payment.created
payment.status_changed
```

---

# Các Consumer

## Payment Processor

Consume:

```text id="jlwne5"
payment.created
```

Chức năng:

* xử lý thanh toán
* cập nhật trạng thái payment
* publish PaymentStatusChanged

---

## Notification Service

Consume:

```text id="jlwnh0"
payment.created
```

Chức năng:

* gửi email
* retry khi gửi thất bại

---

## Audit Service

Consume:

```text id="jlwnk0"
payment.created
payment.status_changed
```

Chức năng:

* ghi log sự kiện
* audit event lifecycle

---

## Analytics Service

Consume:

```text id="jlwnn1"
payment.created
```

Chức năng:

* thống kê sự kiện
* xử lý analytics

---

# Giả lập lỗi

Hệ thống hỗ trợ giả lập lỗi để demo.

## Notification Failure

Chạy:

```bash id="jlwnqi"
SIMULATE_NOTIFICATION_FAILURE=true docker compose up --build
```

Kết quả:

* Notification retry 3 lần
* Payment vẫn SUCCESS
* Các service khác vẫn hoạt động

Mục đích demo:

* fault isolation
* retry mechanism
* asynchronous processing

---

# Theo dõi sự kiện

Trang quản trị event:

```text id="jlwntq"
http://localhost:3000/admin/events
```

Hiển thị:

* event lifecycle
* retry count
* routing key
* trạng thái consumer
* timestamp

---

# Cấu trúc database

Các bảng chính:

| Bảng          | Ý nghĩa              |
| ------------- | -------------------- |
| users         | người dùng           |
| products      | sản phẩm             |
| orders        | đơn hàng             |
| order_items   | chi tiết đơn hàng    |
| payments      | giao dịch thanh toán |
| event_history | lịch sử sự kiện      |

---