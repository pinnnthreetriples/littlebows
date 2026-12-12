B="http://127.0.0.1:8745"; mkdir -p cov2
run(){ node cov.mjs cov2/$1 "$B/$2" ${4:-390} ${5:-780} 1 $3 | head -1 | cut -c1-150 | sed "s/^/$1: /"; }
run w_idle "index.html" cs_idle14.json
run w_touch "index.html?touch=1" cs_idle14.json
run w_home "index.html?home=1" cs_idle14.json
run w_wide "index.html" cs_idle14.json 1000 700
run w_small "index.html?to=2" cs_spin.json 360 640
for i in 0 1 2 3 4 5 6 7; do run w_show$i "index.html?show=$i" cs_win_all.json; done
for i in 0 1 2 3 4 5 6 7; do run s_show$i "index.html?set=star&show=$i" cs_win_main.json; done
for i in 0 3 6; do run r_show$i "index.html?set=reg&show=$i" cs_win_all.json; done
run w_tap "index.html?show=4" cs_win_tap.json
run w_main1 "index.html?show=1" cs_win_main.json
run w_main3 "index.html?show=3" cs_win_main.json
run w_main6 "index.html?show=6" cs_win_main.json
run w_wideshow "index.html?show=7" cs_win_all.json 1000 700
run w_to3 "index.html?to=3" cs_turbo.json
run w_to0 "index.html?to=0" cs_turbo.json
run w_to6 "index.html?to=6" cs_spin.json
run s_to0 "index.html?set=star&to=0" cs_turbo.json
run s_to1 "index.html?set=star&to=1" cs_spin.json
run r_to3 "index.html?set=reg&to=3" cs_spin.json
run w_pay "index.html?tr=0&bal=40" cs_go.json
run w_broke "index.html?tr=0&bal=0" cs_go.json
run w_go "index.html" cs_go.json
RM=1 run w_rm "index.html?to=1" cs_spin.json
RM=1 run w_rmshow "index.html?show=6" cs_win_all.json
run h_idle "shell/v3.html" cs_h_idle.json 390 844
run h_shop "shell/v3.html" cs_h_shop.json 390 844
run h_offer "shell/v3.html" cs_h_offer.json 390 844
run h_enter "shell/v3.html" cs_h_enter.json 390 844
run h_none "shell/v3.html" cs_h_none.json 390 844
run h_small "shell/v3.html" cs_h_shop.json 360 640
run h_big "shell/v3.html" cs_h_idle.json 430 932
run h_wide "shell/v3.html" cs_h_offer.json 1000 700
for t in 2 3 4; do run h_tp$t "shell/v3.html?tp=$t" cs_h_none.json 390 844; done
RM=1 run h_rm "shell/v3.html" cs_h_shop.json 390 844
run f_home "funnel/home.html" cs_f_home.json
run f_home2 "funnel/home.html?top=1&daily=wait&super=live&burn=1" cs_f_home.json
run f_home3 "funnel/home.html?sheet=almost&ord=tries" cs_f_sheet.json
run f_home4 "funnel/home.html?sheet=why" cs_f_sheet.json
run f_alm "funnel/almost.html" cs_f_sheet.json
run f_alm2 "funnel/almost.html?have=3&ord=tries" cs_f_sheet.json
run f_alm3 "funnel/almost.html?have=80&ord=full" cs_f_sheet.json
run f_wh "funnel/wheel.html?paid=1" cs_f_wheel.json
run f_wh2 "funnel/wheel.html?w=star&paid=1&burn=1&bal=30" cs_f_wheel.json
run f_wh3 "funnel/wheel.html?res=welcome" cs_f_wheel.json
run f_wh4 "funnel/wheel.html?paid=1&tr=0&bal=0&burn=1" cs_f_wheel.json
RM=1 run f_rm "funnel/home.html?burn=1" cs_f_home.json
run sg "ds/styleguide.html" cs_sg.json 900 1300
ls cov2/*.cov.json | wc -l
