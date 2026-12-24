# Shadow Rent Index

**Rent moves first. Official rent inflation follows about a year later.**

[![Daily collect and publish](https://github.com/aansensei/shadow-rent-index/actions/workflows/daily.yml/badge.svg)](https://github.com/aansensei/shadow-rent-index/actions/workflows/daily.yml)

Live site: <https://aansensei.dev/shadow-rent-index/>

[English](#what-it-shows) | [Tiếng Việt](#tiếng-việt)

![The official CPI rent line slides back 13 months until it sits on the asking rent line](docs/images/drag-the-shadow.gif)

## What it shows

Shelter is about a third of the US Consumer Price Index. CPI rent measures what all tenants are paying, including leases signed long ago, so it trails what a new lease costs today. The site lets you drag the official line back in time until it fits the market.

With data through November 2026 (the site recomputes these every day):

| | |
| --- | --- |
| Best fit delay, United States | 13 months |
| Correlation at that delay | 0.90 (0.14 with no delay) |
| January 2022 | asking rent up 15.3% on the year, CPI rent up 3.8% |

That asking rents lead CPI rent is well documented. This project makes it visible and keeps it updated. It does not claim a new finding.

### Madison

A post for typical asking rent in each ZIP code, on ground shaded by the change over a year.

![Map of Madison ZIP codes with a rent post on each](docs/images/madison.png)

### Where does your rent sit?

Every home listed today by one local landlord, one dot each.

![A dot for each listed home, with the visitor's rent marked](docs/images/rent-check.png)

## How it works

```
GitHub Actions, every day at 13:17 UTC
  pipeline/collect.py   read three public sources, save them under data/
  pipeline/build.py     compute yearly changes and the best delay, write site.json
  web/                  React and TypeScript, hand drawn SVG, published on GitHub Pages
```

No server, no database, no secrets, and nothing runs on a personal computer.

| Source | What it gives | How often it changes |
| --- | --- | --- |
| [Zillow Observed Rent Index](https://www.zillow.com/research/data/) | typical asking rent, United States, Madison metro and ZIP codes | monthly |
| [CPI rent of primary residence](https://fred.stlouisfed.org/series/CUUR0000SEHA) (BLS via FRED) | the official figure | monthly |
| [Madison Property Management](https://www.madisonproperty.com/SearchResults) | asking rent of each listed home | daily |
| [Census TIGERweb](https://tigerweb.geo.census.gov/) | ZIP and lake outlines | fetched once |

The listing collector sends one page request a day under its own name and stops if `robots.txt` disallows that page. If a source fails, the last good copy stays on the site, it is marked old, and the run turns red.

**Delay:** for each shift from 0 to 24 months, the correlation between the yearly change in asking rent at month *t* and in CPI rent at month *t + shift*. The shift with the highest correlation wins.

## Run it

Python 3.10 or newer (standard library only) and Node 24.

```sh
python -m unittest discover -s pipeline
python pipeline/collect.py
python pipeline/build.py
cd web
npm ci
npm run dev
```

## Limits

- Asking rents are not signed rents, and they are not what sitting tenants pay.
- CPI is not published for Madison, so the delay is measured nationally.
- One large swing, 2021 to 2023, drives most of the fit. It is not a forecast.
- The daily listings come from one landlord, mostly near campus and downtown. Single rooms and sublets are left out.
- The daily local record starts on 24 December 2026.

## What changed from version 1

The first version scraped apartments.com from a laptop into PostgreSQL and showed it in Streamlit. Its rows carried no date and repeated on every run (14,963 rows for 591 addresses), so its listing count was inflated and it could not show change over time. Price ranges were also recorded as studio rents. Version 2 replaces the sources, keeps one dated snapshot per day and needs no database.

## Tiếng Việt

**Giá thuê ngoài thị trường đi trước, con số lạm phát chính thức đi sau khoảng một năm.**

Chi phí nhà ở chiếm khoảng một phần ba CPI của Mỹ. CPI tiền thuê đo số tiền mọi người thuê đang trả, gồm cả hợp đồng ký từ lâu, nên nó chậm hơn giá của một hợp đồng mới. Trang web cho bạn kéo đường CPI lùi về quá khứ đến khi nó khớp với đường thị trường: khớp nhất ở 13 tháng (tương quan 0,90, so với 0,14 khi không lùi).

Trang còn có bản đồ giá thuê theo ZIP ở Madison, và công cụ cho bạn biết giá thuê của mình đứng ở đâu so với các căn đang rao hôm nay.

**Cách chạy:** GitHub Actions thu thập dữ liệu mỗi ngày, lưu vào thư mục `data/` và đăng lại trang trên GitHub Pages. Không cần server, database hay máy cá nhân.

**Giới hạn:** giá rao không phải giá đã ký. CPI không công bố riêng cho Madison. Danh sách hằng ngày đến từ một công ty cho thuê, nên chỉ là một mẫu. Tương quan trong quá khứ không phải dự báo.

## Series

Part 1 of a series on hidden inflation. Part 2 is [The Shrinkflation Detective](https://github.com/aansensei/shrinkflation-detective), which tracks shrinking package sizes.

Not affiliated with Zillow, BLS, the Census Bureau or Madison Property Management. Code under the [MIT License](LICENSE).
