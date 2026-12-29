<p align="center"><a href="https://aansensei.dev/shadow-rent-index/"><picture>
<source media="(max-width: 767px) and (prefers-color-scheme: dark)" srcset="docs/images/banner-dark-phone.svg">
<source media="(max-width: 767px)" srcset="docs/images/banner-light-phone.svg">
<source media="(prefers-color-scheme: dark)" srcset="docs/images/banner-dark.svg">
<img src="docs/images/banner-light.svg" width="900" alt="Animated chart of US rent inflation. The official CPI rent line slides back month by month until it lies on the asking rent line.">
</picture></a></p>

# Shadow Rent Index

**Rent moves first. Official rent inflation follows about a year later.**

[![Daily collect and publish](https://github.com/aansensei/shadow-rent-index/actions/workflows/daily.yml/badge.svg)](https://github.com/aansensei/shadow-rent-index/actions/workflows/daily.yml)

Live site: <https://aansensei.dev/shadow-rent-index/>

[English](#what-it-shows) | [Tiếng Việt](#tiếng-việt)

![3D map of Madison: a rent post grows on each ZIP code as the months pass, then the view flies down to the UW campus](docs/images/madison.gif)

## What it shows

Shelter is about a third of the US Consumer Price Index. CPI rent measures what all tenants are paying, including leases signed long ago, so it trails what a new lease costs today. The site lets you drag the official line back in time until it fits the market.

With data through November 2026 (the site recomputes these every day):

| | |
| --- | --- |
| Best fit delay, United States | 13 months |
| Correlation at that delay | 0.90 (0.14 with no delay) |
| January 2022 | asking rent up 15.3% on the year, CPI rent up 3.8% |

That asking rents lead CPI rent is well documented. This project makes it visible and keeps it updated. It does not claim a new finding.

### Forecast, with its own scorecard

The delay implies what CPI rent will do next. Before it is shown, the model is replayed on the past using only the months known at each date, and compared with "no change".

| Months ahead | Market model miss | "No change" miss |
| --- | --- | --- |
| 3 | 1.63 | **0.74** |
| 6 | 2.25 | **1.45** |
| 12 | **1.15** | 2.74 |

Root mean square error in percentage points, test months from January 2021. The model is only worth using about a year out, and the site says so. Each forecast at that distance is recorded once in `data/forecast_record.json` and never rewritten, so it can be scored when BLS publishes.

![Forecast of CPI rent and the backtest against no change](docs/images/forecast.png)

### A dashboard that filters itself

Filter by bedrooms, area, price band or move in month and every number and chart follows: median with a bootstrap 95% interval, total asking rent (rent roll), rent per square foot, income needed at 30% of pay, lowest and highest rent, a box plot of the selection against all homes, a second source covering campus and downtown buildings from many landlords, and a sortable listing table with CSV download. Day to day changes (new, gone, raised, cut) appear from the second collection.

![Filters, headline figures and four charts](docs/images/dashboard.png)

![Rents by size across campus and downtown buildings from the second source](docs/images/market.png)

![Totals and intervals by area](docs/images/areas.png)

### A fair price for a home

A hedonic model (ordinary least squares on log rent) refitted on every build. With the listings of 24 December 2026 it explains 86% of the differences in rent, with a typical leave one out miss of 11.8%. It is shown next to comparable listings and says when the two disagree.

![Price estimator and the effect of each factor with its interval](docs/images/estimate.png)

### Madison

A model of the metro you can turn: a pillar for typical asking rent in each ZIP code, casting a real shadow, on ground colored by the change over a year. Play the years to watch the pillars grow, or zoom to the UW campus and the Isthmus. Drawn with three.js, which is only downloaded with this section. Campus outline © OpenStreetMap contributors.

![Map of Madison ZIP codes with a rent post on each](docs/images/madison.png)

### Where does your rent sit?

Every home listed today by one local landlord, one dot each.

![A dot for each listed home, with the visitor's rent marked](docs/images/rent-check.png)

## How it works

```
GitHub Actions, twice a day, scheduled for 07:17 and 15:17 UTC (GitHub often starts hours later)
  pipeline/collect.py   read four public sources, save them under data/
  pipeline/build.py     compute the delay, forecast, backtest and price model, write site.json
  pipeline/banner.py    draw the animated banner above from the same data
  web/                  React and TypeScript, hand drawn SVG charts, three.js map, published on GitHub Pages
```

No server, no database, no secrets, and nothing runs on a personal computer.

| Source | What it gives | How often it changes |
| --- | --- | --- |
| [Zillow Observed Rent Index](https://www.zillow.com/research/data/) | typical asking rent, United States, Madison metro and ZIP codes | monthly |
| [CPI rent of primary residence](https://fred.stlouisfed.org/series/CUUR0000SEHA) (BLS via FRED) | the official figure | monthly |
| [Madison Property Management](https://www.madisonproperty.com/SearchResults) | asking rent of each listed home | daily |
| [Madison Campus and Downtown Apartments](https://www.madisoncampusanddowntownapartments.com/search.j) | floor plan rents and rented status, many landlords, campus and downtown ZIP codes | daily |
| [Census TIGERweb](https://tigerweb.geo.census.gov/) | ZIP and lake outlines | fetched once |
| [OpenStreetMap](https://www.openstreetmap.org/copyright) | UW campus outline | fetched once |

Each listing collector reads its source once per run, twice a day, under its own name and stops if `robots.txt` disallows that page. If a source fails, the last good copy stays on the site, it is marked old, and the run turns red.

**Price model:** log rent on log floor area, bedroom count, bathrooms, area, building type and whether the home is open now.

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
- One large swing, 2021 to 2023, drives most of the fit. The forecast rests on that fit, so read it with its backtest: at 3 and 6 months it did worse than assuming no change.
- The home by home list comes from one landlord, mostly near campus and downtown. Single rooms and sublets are left out.
- The second source gives advertised ranges per floor plan, not one rent per home, so it is summarized separately.
- The daily local record starts on 24 December 2026.

## What changed from version 1

The first version scraped apartments.com from a laptop into PostgreSQL and showed it in Streamlit. Its rows carried no date and repeated on every run (14,963 rows for 591 addresses), so its listing count was inflated and it could not show change over time. Price ranges were also recorded as studio rents. Version 2 replaces the sources, keeps one dated snapshot per day and needs no database.

## Tiếng Việt

**Giá thuê ngoài thị trường đi trước, con số lạm phát chính thức đi sau khoảng một năm.**

Chi phí nhà ở chiếm khoảng một phần ba CPI của Mỹ. CPI tiền thuê đo số tiền mọi người thuê đang trả, gồm cả hợp đồng ký từ lâu, nên nó chậm hơn giá của một hợp đồng mới. Trang web cho bạn kéo đường CPI lùi về quá khứ đến khi nó khớp với đường thị trường: khớp nhất ở 13 tháng (tương quan 0,90, so với 0,14 khi không lùi).

Trang còn có:

* Dự báo CPI tiền thuê, kèm kiểm tra lùi: ở mốc 12 tháng sai số 1,15 điểm so với 2,74 của cách đoán "không đổi". Ở 3 và 6 tháng thì thua, và trang nói rõ.
* Dashboard lọc theo phòng ngủ, khu vực, mức giá, tháng dọn vào: giá giữa kèm khoảng tin cậy 95%, tổng tiền thuê theo khu, giá mỗi sq ft, thu nhập cần có, tải CSV.
* Mô hình ước giá hợp lý cho một căn, đặt cạnh các căn tương tự đang rao.
* Bản đồ giá thuê theo ZIP chạy theo thời gian, và công cụ xem giá thuê của bạn đứng ở đâu.

**Cách chạy:** GitHub Actions thu thập dữ liệu mỗi ngày, lưu vào thư mục `data/` và đăng lại trang trên GitHub Pages. Không cần server, database hay máy cá nhân.

**Giới hạn:** giá rao không phải giá đã ký. CPI không công bố riêng cho Madison. Danh sách hằng ngày đến từ một công ty cho thuê, nên chỉ là một mẫu. Tương quan trong quá khứ không phải dự báo.

## Series

Part 1 of a series on hidden inflation. Part 2 is [The Shrinkflation Detective](https://github.com/aansensei/shrinkflation-detective), which tracks shrinking package sizes.

## Disclaimer

A personal research project, not financial, investment, legal or housing advice. Forecasts and price estimates are statistical models of public data and can be wrong. Rents shown are asking rents, and the daily list is one landlord's. Not affiliated with or endorsed by Zillow, BLS, the Census Bureau, OpenStreetMap, Madison Property Management, Madison Campus and Downtown Apartments or the University of Wisconsin.

Code under the [MIT License](LICENSE).
