/* =========================================================
   轻燃 · 数据层
   食物营养值为常见参考值（每 100g），不同品牌/做法会有差异。
   ========================================================= */

const APP_VERSION = 1;
const STORAGE_KEY = "qingran.fit.v1";

const ACTIVITY_LEVELS = {
  sedentary: { label: "久坐为主", factor: 1.2, desc: "办公室、很少走动" },
  light: { label: "轻度活动", factor: 1.375, desc: "日常走动较多" },
  moderate: { label: "中度活动", factor: 1.55, desc: "每周训练 3–4 次" },
  active: { label: "高度活动", factor: 1.725, desc: "体力工作或高强度训练" },
};

const GOAL_LABELS = {
  0.25: "温和",
  0.5: "标准",
  0.75: "较快",
};

const EQUIPMENT_LABELS = {
  bodyweight: "自重 / 家里",
  dumbbell: "哑铃",
  gym: "健身房",
};

const EXPERIENCE_LABELS = {
  beginner: "刚开始",
  intermediate: "有基础",
  advanced: "比较熟练",
};

const MEALS = [
  { key: "breakfast", label: "早餐", icon: "flame" },
  { key: "lunch", label: "午餐", icon: "utensils" },
  { key: "dinner", label: "晚餐", icon: "moon" },
  { key: "snack", label: "加餐", icon: "sparkle" },
];

/* ---------------- Food database ---------------- */

const FOODS = [
  // 主食
  { id: "rice_cooked", name: "米饭（熟）", cat: "staple", kcal: 116, p: 2.6, c: 25.9, f: 0.3, unit: { label: "1 碗", grams: 150 } },
  { id: "rice_raw", name: "大米（生）", cat: "staple", kcal: 346, p: 7.4, c: 77.9, f: 0.8 },
  { id: "congee", name: "白粥", cat: "staple", kcal: 46, p: 1.1, c: 9.9, f: 0.2, unit: { label: "1 碗", grams: 250 } },
  { id: "mantou", name: "馒头", cat: "staple", kcal: 223, p: 7.0, c: 47.0, f: 1.1, unit: { label: "1 个", grams: 100 } },
  { id: "noodles_cooked", name: "面条（熟）", cat: "staple", kcal: 110, p: 3.6, c: 23.0, f: 0.4, unit: { label: "1 碗", grams: 200 } },
  { id: "noodles_raw", name: "挂面（生）", cat: "staple", kcal: 348, p: 10.3, c: 74.5, f: 0.8 },
  { id: "wholewheat_bread", name: "全麦面包", cat: "staple", kcal: 246, p: 12.0, c: 41.0, f: 4.2, unit: { label: "1 片", grams: 35 } },
  { id: "white_bread", name: "白吐司", cat: "staple", kcal: 266, p: 8.9, c: 49.0, f: 3.3, unit: { label: "1 片", grams: 30 } },
  { id: "oats", name: "燕麦片（干）", cat: "staple", kcal: 377, p: 13.5, c: 66.3, f: 6.5, unit: { label: "1 份", grams: 40 } },
  { id: "sweet_potato", name: "红薯（蒸）", cat: "staple", kcal: 86, p: 1.6, c: 20.1, f: 0.1, unit: { label: "1 个", grams: 200 } },
  { id: "potato", name: "土豆（蒸）", cat: "staple", kcal: 77, p: 2.0, c: 17.5, f: 0.1, unit: { label: "1 个", grams: 150 } },
  { id: "corn", name: "玉米（熟）", cat: "staple", kcal: 112, p: 4.0, c: 22.8, f: 1.2, unit: { label: "1 根", grams: 150 } },
  { id: "pasta", name: "意面（熟）", cat: "staple", kcal: 158, p: 5.8, c: 30.9, f: 0.9, unit: { label: "1 碗", grams: 200 } },
  { id: "buckwheat", name: "荞麦面（熟）", cat: "staple", kcal: 118, p: 4.8, c: 24.0, f: 0.5, unit: { label: "1 碗", grams: 200 } },
  { id: "rice_noodle", name: "米粉（熟）", cat: "staple", kcal: 110, p: 1.8, c: 24.5, f: 0.2, unit: { label: "1 碗", grams: 200 } },
  { id: "quinoa", name: "藜麦（熟）", cat: "staple", kcal: 120, p: 4.4, c: 21.3, f: 1.9, unit: { label: "1 碗", grams: 150 } },

  // 蛋白质
  { id: "egg", name: "鸡蛋", cat: "protein", kcal: 144, p: 12.6, c: 1.1, f: 9.9, unit: { label: "1 个", grams: 50 } },
  { id: "egg_white", name: "蛋白", cat: "protein", kcal: 52, p: 10.9, c: 0.7, f: 0.2, unit: { label: "1 个", grams: 30 } },
  { id: "chicken_breast", name: "鸡胸肉（熟）", cat: "protein", kcal: 165, p: 31.0, c: 0, f: 3.6, unit: { label: "1 块", grams: 120 } },
  { id: "chicken_thigh", name: "鸡腿肉（去皮熟）", cat: "protein", kcal: 181, p: 24.0, c: 0, f: 9.0, unit: { label: "1 份", grams: 120 } },
  { id: "beef_lean", name: "瘦牛肉（熟）", cat: "protein", kcal: 190, p: 27.0, c: 0, f: 9.0, unit: { label: "1 份", grams: 120 } },
  { id: "pork_tenderloin", name: "猪里脊（熟）", cat: "protein", kcal: 155, p: 26.0, c: 0, f: 5.5, unit: { label: "1 份", grams: 120 } },
  { id: "salmon", name: "三文鱼", cat: "protein", kcal: 208, p: 20.4, c: 0, f: 13.4, unit: { label: "1 份", grams: 120 } },
  { id: "shrimp", name: "虾仁", cat: "protein", kcal: 99, p: 20.6, c: 0.2, f: 1.4, unit: { label: "1 份", grams: 100 } },
  { id: "tuna_can", name: "金枪鱼（水浸）", cat: "protein", kcal: 116, p: 25.5, c: 0, f: 0.8, unit: { label: "1 罐", grams: 100 } },
  { id: "tofu", name: "北豆腐", cat: "protein", kcal: 98, p: 10.1, c: 2.8, f: 5.6, unit: { label: "1 块", grams: 150 } },
  { id: "silken_tofu", name: "嫩豆腐", cat: "protein", kcal: 57, p: 5.7, c: 2.0, f: 2.9, unit: { label: "1 盒", grams: 250 } },
  { id: "soy_milk", name: "无糖豆浆", cat: "protein", kcal: 31, p: 3.0, c: 1.2, f: 1.6, unit: { label: "1 杯", grams: 250 } },
  { id: "protein_powder", name: "乳清蛋白粉", cat: "protein", kcal: 400, p: 80.0, c: 8.0, f: 5.0, unit: { label: "1 勺", grams: 30 } },

  // 乳品
  { id: "milk", name: "牛奶", cat: "dairy", kcal: 54, p: 3.0, c: 5.0, f: 3.2, unit: { label: "1 盒", grams: 250 } },
  { id: "yogurt", name: "无糖酸奶", cat: "dairy", kcal: 72, p: 3.5, c: 4.7, f: 4.0, unit: { label: "1 杯", grams: 150 } },
  { id: "greek_yogurt", name: "希腊酸奶（无糖）", cat: "dairy", kcal: 97, p: 9.0, c: 3.6, f: 5.0, unit: { label: "1 杯", grams: 150 } },
  { id: "cheese", name: "低脂奶酪", cat: "dairy", kcal: 220, p: 25.0, c: 2.0, f: 12.0, unit: { label: "1 片", grams: 20 } },

  // 蔬菜
  { id: "broccoli", name: "西兰花", cat: "veg", kcal: 34, p: 2.8, c: 6.6, f: 0.4 },
  { id: "spinach", name: "菠菜", cat: "veg", kcal: 23, p: 2.9, c: 3.6, f: 0.4 },
  { id: "lettuce", name: "生菜", cat: "veg", kcal: 15, p: 1.4, c: 2.9, f: 0.1 },
  { id: "tomato", name: "番茄", cat: "veg", kcal: 18, p: 0.9, c: 3.9, f: 0.2, unit: { label: "1 个", grams: 180 } },
  { id: "cucumber", name: "黄瓜", cat: "veg", kcal: 15, p: 0.7, c: 3.6, f: 0.1, unit: { label: "1 根", grams: 200 } },
  { id: "carrot", name: "胡萝卜", cat: "veg", kcal: 41, p: 0.9, c: 9.6, f: 0.2, unit: { label: "1 根", grams: 100 } },
  { id: "mushroom", name: "蘑菇", cat: "veg", kcal: 22, p: 3.1, c: 3.3, f: 0.3 },
  { id: "bellpepper", name: "彩椒", cat: "veg", kcal: 20, p: 0.9, c: 4.6, f: 0.2, unit: { label: "1 个", grams: 150 } },
  { id: "eggplant", name: "茄子", cat: "veg", kcal: 25, p: 1.0, c: 5.9, f: 0.2 },
  { id: "pumpkin", name: "南瓜", cat: "veg", kcal: 26, p: 1.0, c: 6.5, f: 0.1 },
  { id: "cabbage", name: "卷心菜", cat: "veg", kcal: 25, p: 1.3, c: 5.8, f: 0.1 },
  { id: "cauliflower", name: "菜花", cat: "veg", kcal: 25, p: 1.9, c: 5.0, f: 0.3 },
  { id: "green_beans", name: "四季豆", cat: "veg", kcal: 31, p: 1.8, c: 7.0, f: 0.2 },
  { id: "kimchi", name: "泡菜", cat: "veg", kcal: 20, p: 1.1, c: 3.5, f: 0.5 },

  // 水果
  { id: "apple", name: "苹果", cat: "fruit", kcal: 52, p: 0.3, c: 13.8, f: 0.2, unit: { label: "1 个", grams: 180 } },
  { id: "banana", name: "香蕉", cat: "fruit", kcal: 89, p: 1.1, c: 22.8, f: 0.3, unit: { label: "1 根", grams: 120 } },
  { id: "orange", name: "橙子", cat: "fruit", kcal: 47, p: 0.9, c: 11.8, f: 0.1, unit: { label: "1 个", grams: 150 } },
  { id: "blueberry", name: "蓝莓", cat: "fruit", kcal: 57, p: 0.7, c: 14.5, f: 0.3 },
  { id: "strawberry", name: "草莓", cat: "fruit", kcal: 32, p: 0.7, c: 7.7, f: 0.3 },
  { id: "grape", name: "葡萄", cat: "fruit", kcal: 69, p: 0.7, c: 18.1, f: 0.2 },
  { id: "watermelon", name: "西瓜", cat: "fruit", kcal: 30, p: 0.6, c: 7.6, f: 0.2 },
  { id: "pear", name: "梨", cat: "fruit", kcal: 57, p: 0.4, c: 15.2, f: 0.1, unit: { label: "1 个", grams: 200 } },
  { id: "kiwi", name: "猕猴桃", cat: "fruit", kcal: 61, p: 1.1, c: 14.7, f: 0.5, unit: { label: "1 个", grams: 90 } },
  { id: "avocado", name: "牛油果", cat: "fruit", kcal: 160, p: 2.0, c: 8.5, f: 14.7, unit: { label: "1 个", grams: 150 } },
  { id: "mango", name: "芒果", cat: "fruit", kcal: 60, p: 0.8, c: 15.0, f: 0.4, unit: { label: "1 个", grams: 200 } },
  { id: "dragonfruit", name: "火龙果", cat: "fruit", kcal: 60, p: 1.2, c: 13.0, f: 0.1, unit: { label: "1 个", grams: 300 } },

  // 常见菜 / 外食
  { id: "beef_noodle", name: "兰州牛肉面", cat: "dish", kcal: 110, p: 6.0, c: 15.0, f: 3.0, unit: { label: "1 碗", grams: 500 } },
  { id: "fried_rice", name: "蛋炒饭", cat: "dish", kcal: 188, p: 5.0, c: 28.0, f: 6.5, unit: { label: "1 盘", grams: 350 } },
  { id: "dumplings", name: "猪肉水饺", cat: "dish", kcal: 230, p: 9.0, c: 28.0, f: 9.0, unit: { label: "1 个", grams: 20 } },
  { id: "baozi", name: "肉包子", cat: "dish", kcal: 225, p: 7.0, c: 35.0, f: 6.5, unit: { label: "1 个", grams: 80 } },
  { id: "jianbing", name: "煎饼果子", cat: "dish", kcal: 220, p: 7.0, c: 30.0, f: 8.0, unit: { label: "1 个", grams: 200 } },
  { id: "huangmenji", name: "黄焖鸡", cat: "dish", kcal: 150, p: 12.0, c: 8.0, f: 8.0, unit: { label: "1 份", grams: 400 } },
  { id: "kungpao", name: "宫保鸡丁", cat: "dish", kcal: 200, p: 12.0, c: 10.0, f: 13.0 },
  { id: "mapo_tofu", name: "麻婆豆腐", cat: "dish", kcal: 120, p: 8.0, c: 6.0, f: 8.0 },
  { id: "tomato_egg", name: "番茄炒蛋", cat: "dish", kcal: 90, p: 4.5, c: 5.0, f: 6.0 },
  { id: "stirfry_veg", name: "清炒时蔬", cat: "dish", kcal: 50, p: 1.5, c: 5.0, f: 3.0 },
  { id: "grilled_fish", name: "烤鱼", cat: "dish", kcal: 150, p: 20.0, c: 2.0, f: 7.0 },
  { id: "malatang", name: "麻辣烫", cat: "dish", kcal: 100, p: 6.0, c: 8.0, f: 5.0, unit: { label: "1 份", grams: 500 } },
  { id: "sandwich", name: "三明治", cat: "dish", kcal: 250, p: 10.0, c: 30.0, f: 10.0, unit: { label: "1 个", grams: 150 } },
  { id: "sushi", name: "寿司", cat: "dish", kcal: 150, p: 6.0, c: 26.0, f: 2.0, unit: { label: "1 个", grams: 30 } },

  // 零食
  { id: "almonds", name: "巴旦木", cat: "snack", kcal: 579, p: 21.2, c: 21.6, f: 49.9, unit: { label: "1 小把", grams: 15 } },
  { id: "walnuts", name: "核桃仁", cat: "snack", kcal: 654, p: 15.2, c: 13.7, f: 65.2, unit: { label: "1 小把", grams: 15 } },
  { id: "peanuts", name: "花生", cat: "snack", kcal: 567, p: 25.8, c: 16.1, f: 49.2, unit: { label: "1 小把", grams: 15 } },
  { id: "dark_chocolate", name: "黑巧克力", cat: "snack", kcal: 546, p: 4.9, c: 61.2, f: 31.3, unit: { label: "1 块", grams: 10 } },
  { id: "potato_chips", name: "薯片", cat: "snack", kcal: 536, p: 7.0, c: 53.0, f: 35.0, unit: { label: "1 小包", grams: 40 } },
  { id: "cookies", name: "曲奇饼干", cat: "snack", kcal: 458, p: 6.0, c: 68.0, f: 18.0, unit: { label: "1 块", grams: 12 } },
  { id: "icecream", name: "冰淇淋", cat: "snack", kcal: 207, p: 3.5, c: 24.0, f: 11.0, unit: { label: "1 球", grams: 60 } },

  // 油脂调味
  { id: "olive_oil", name: "橄榄油", cat: "fat", kcal: 884, p: 0, c: 0, f: 100, unit: { label: "1 勺", grams: 10 } },
  { id: "peanut_oil", name: "花生油", cat: "fat", kcal: 899, p: 0, c: 0, f: 100, unit: { label: "1 勺", grams: 10 } },
  { id: "sesame_oil", name: "香油", cat: "fat", kcal: 884, p: 0, c: 0, f: 100, unit: { label: "1 勺", grams: 10 } },
  { id: "butter", name: "黄油", cat: "fat", kcal: 717, p: 0.9, c: 0.1, f: 81.1, unit: { label: "1 块", grams: 10 } },
  { id: "mayonnaise", name: "蛋黄酱", cat: "fat", kcal: 680, p: 1.0, c: 1.0, f: 75.0, unit: { label: "1 勺", grams: 15 } },
  { id: "peanut_butter", name: "花生酱", cat: "fat", kcal: 588, p: 25.0, c: 20.0, f: 50.0, unit: { label: "1 勺", grams: 15 } },

  // 饮品
  { id: "cola", name: "可乐", cat: "drink", kcal: 43, p: 0, c: 10.6, f: 0, unit: { label: "1 罐", grams: 330 } },
  { id: "zero_cola", name: "无糖可乐", cat: "drink", kcal: 0, p: 0, c: 0, f: 0, unit: { label: "1 罐", grams: 330 } },
  { id: "americano", name: "美式咖啡", cat: "drink", kcal: 2, p: 0.1, c: 0, f: 0, unit: { label: "1 杯", grams: 350 } },
  { id: "latte", name: "拿铁", cat: "drink", kcal: 55, p: 3.0, c: 5.0, f: 2.5, unit: { label: "1 杯", grams: 350 } },
  { id: "milk_tea", name: "珍珠奶茶", cat: "drink", kcal: 70, p: 1.0, c: 12.0, f: 2.0, unit: { label: "1 杯", grams: 500 } },
  { id: "beer", name: "啤酒", cat: "drink", kcal: 43, p: 0.5, c: 3.6, f: 0, unit: { label: "1 罐", grams: 330 } },
  { id: "baijiu", name: "白酒", cat: "drink", kcal: 298, p: 0, c: 0, f: 0, unit: { label: "1 两", grams: 50 } },
  { id: "orange_juice", name: "橙汁", cat: "drink", kcal: 45, p: 0.7, c: 10.4, f: 0.2, unit: { label: "1 杯", grams: 250 } },
  { id: "sports_drink", name: "运动饮料", cat: "drink", kcal: 25, p: 0, c: 6.0, f: 0, unit: { label: "1 瓶", grams: 500 } },
  { id: "coconut_water", name: "椰子水", cat: "drink", kcal: 19, p: 0.7, c: 3.7, f: 0.2, unit: { label: "1 瓶", grams: 330 } },
];

const FOOD_CATS = [
  { key: "all", label: "全部" },
  { key: "staple", label: "主食" },
  { key: "protein", label: "蛋白质" },
  { key: "dairy", label: "乳品" },
  { key: "veg", label: "蔬菜" },
  { key: "fruit", label: "水果" },
  { key: "dish", label: "外食" },
  { key: "snack", label: "零食" },
  { key: "fat", label: "油脂" },
  { key: "drink", label: "饮品" },
  { key: "mine", label: "我的" },
];

/* ---------------- Training moves ---------------- */

const MOVES = {
  bodyweight: {
    squat: { name: "自重深蹲", sets: 3, reps: 15, unit: "次", rest: 75, load: false },
    hinge: { name: "单腿臀桥", sets: 3, reps: 10, unit: "次/侧", rest: 60, load: false, side: true },
    push: { name: "俯卧撑（可跪姿）", sets: 3, reps: 10, unit: "次", rest: 75, load: false },
    pull: { name: "桌边反向划船", sets: 3, reps: 10, unit: "次", rest: 75, load: false },
    press: { name: "派克俯卧撑", sets: 3, reps: 8, unit: "次", rest: 75, load: false },
    lunge: { name: "交替箭步蹲", sets: 3, reps: 10, unit: "次/侧", rest: 75, load: false, side: true },
    glute: { name: "臀桥", sets: 3, reps: 15, unit: "次", rest: 60, load: false },
    core: { name: "平板支撑", sets: 3, reps: 30, unit: "秒", rest: 45, load: false },
    core2: { name: "死虫", sets: 3, reps: 10, unit: "次/侧", rest: 45, load: false, side: true },
    pulldown: { name: "俯身 Y-T-W", sets: 3, reps: 10, unit: "次", rest: 60, load: false },
    lateral: { name: "侧平板支撑", sets: 3, reps: 30, unit: "秒/侧", rest: 45, load: false, side: true },
    curl: { name: "毛巾弯举", sets: 3, reps: 12, unit: "次", rest: 60, load: false },
    tri: { name: "钻石俯卧撑", sets: 3, reps: 8, unit: "次", rest: 75, load: false },
    calf: { name: "提踵", sets: 3, reps: 20, unit: "次", rest: 45, load: false },
    legcurl: { name: "单腿臀桥", sets: 3, reps: 10, unit: "次/侧", rest: 60, load: false, side: true },
  },
  dumbbell: {
    squat: { name: "高脚杯深蹲", sets: 3, reps: 10, unit: "次", rest: 90, load: true },
    hinge: { name: "哑铃罗马尼亚硬拉", sets: 3, reps: 10, unit: "次", rest: 90, load: true },
    push: { name: "哑铃地板卧推", sets: 3, reps: 10, unit: "次", rest: 90, load: true },
    pull: { name: "单臂哑铃划船", sets: 3, reps: 10, unit: "次/侧", rest: 75, load: true, side: true },
    press: { name: "哑铃肩推", sets: 3, reps: 10, unit: "次", rest: 75, load: true },
    lunge: { name: "哑铃箭步蹲", sets: 3, reps: 10, unit: "次/侧", rest: 90, load: true, side: true },
    glute: { name: "哑铃臀桥", sets: 3, reps: 12, unit: "次", rest: 75, load: true },
    core: { name: "平板支撑", sets: 3, reps: 30, unit: "秒", rest: 45, load: false },
    core2: { name: "死虫", sets: 3, reps: 10, unit: "次/侧", rest: 45, load: false, side: true },
    pulldown: { name: "哑铃俯身划船", sets: 3, reps: 10, unit: "次", rest: 75, load: true },
    lateral: { name: "哑铃侧平举", sets: 3, reps: 15, unit: "次", rest: 60, load: true },
    curl: { name: "哑铃弯举", sets: 3, reps: 12, unit: "次", rest: 60, load: true },
    tri: { name: "哑铃颈后臂屈伸", sets: 3, reps: 12, unit: "次", rest: 60, load: true },
    calf: { name: "哑铃提踵", sets: 3, reps: 20, unit: "次", rest: 45, load: true },
    legcurl: { name: "哑铃直腿硬拉", sets: 3, reps: 10, unit: "次", rest: 75, load: true },
  },
  gym: {
    squat: { name: "杠铃深蹲", sets: 3, reps: 8, unit: "次", rest: 120, load: true },
    hinge: { name: "罗马尼亚硬拉", sets: 3, reps: 8, unit: "次", rest: 120, load: true },
    push: { name: "杠铃卧推", sets: 3, reps: 8, unit: "次", rest: 120, load: true },
    pull: { name: "坐姿划船", sets: 3, reps: 10, unit: "次", rest: 90, load: true },
    press: { name: "哑铃肩推", sets: 3, reps: 10, unit: "次", rest: 90, load: true },
    lunge: { name: "保加利亚分腿蹲", sets: 3, reps: 10, unit: "次/侧", rest: 90, load: true, side: true },
    glute: { name: "杠铃臀推", sets: 3, reps: 10, unit: "次", rest: 90, load: true },
    core: { name: "绳索卷腹", sets: 3, reps: 12, unit: "次", rest: 60, load: true },
    core2: { name: "悬垂举腿", sets: 3, reps: 10, unit: "次", rest: 60, load: false },
    pulldown: { name: "高位下拉", sets: 3, reps: 10, unit: "次", rest: 90, load: true },
    lateral: { name: "哑铃侧平举", sets: 3, reps: 15, unit: "次", rest: 60, load: true },
    curl: { name: "哑铃弯举", sets: 3, reps: 12, unit: "次", rest: 60, load: true },
    tri: { name: "绳索下压", sets: 3, reps: 12, unit: "次", rest: 60, load: true },
    calf: { name: "提踵机", sets: 3, reps: 15, unit: "次", rest: 60, load: true },
    legcurl: { name: "腿弯举", sets: 3, reps: 12, unit: "次", rest: 60, load: true },
  },
};

const SESSION_DEFS = {
  1: [
    { title: "全身基础", keys: ["squat", "push", "pull", "hinge", "core"] },
  ],
  2: [
    { title: "全身 A", keys: ["squat", "push", "pull", "core"] },
    { title: "全身 B", keys: ["hinge", "press", "pulldown", "glute"] },
  ],
  3: [
    { title: "全身 A", keys: ["squat", "push", "pull", "core"] },
    { title: "全身 B", keys: ["hinge", "press", "pulldown", "glute"] },
    { title: "全身 C", keys: ["lunge", "push", "pull", "core2"] },
  ],
  4: [
    { title: "上肢 A", keys: ["push", "pull", "press", "lateral", "core"] },
    { title: "下肢 A", keys: ["squat", "hinge", "lunge", "calf", "core2"] },
    { title: "上肢 B", keys: ["push", "pulldown", "pull", "curl", "tri"] },
    { title: "下肢 B", keys: ["glute", "legcurl", "lunge", "calf", "core"] },
  ],
  5: [
    { title: "上肢 A", keys: ["push", "pull", "press", "lateral", "core"] },
    { title: "下肢 A", keys: ["squat", "hinge", "lunge", "calf", "core2"] },
    { title: "全身", keys: ["squat", "push", "pulldown", "glute", "tri"] },
    { title: "上肢 B", keys: ["push", "pull", "lateral", "curl", "core"] },
    { title: "下肢 B", keys: ["glute", "legcurl", "lunge", "calf", "core2"] },
  ],
};

const WEEKDAY_ASSIGN = {
  1: [1],
  2: [1, 4],
  3: [1, 3, 5],
  4: [1, 2, 4, 5],
  5: [1, 2, 3, 5, 6],
};

const WEEKDAY_NAMES = ["日", "一", "二", "三", "四", "五", "六"];
const WEEKDAY_FULL = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"];

const CARDIO_TYPES = ["快走", "跑步", "骑行", "游泳", "椭圆机", "HIIT", "球类", "其他"];

const COACH_SYSTEM_PROMPT = `你是「轻燃」里的私人减脂教练，服务对象只有一位用户。你的风格：像一位靠谱、直接但不苛刻的私教，先给结论，再给 2–4 条今天就能做的行动。使用简体中文，简洁，不堆砌术语，不说空话。

你必须遵守：
1. 减脂核心是可持续的热量缺口 + 足够蛋白质 + 力量训练 + 睡眠。优先保住肌肉和依从性，不追求快速掉秤。
2. 不要建议极端节食、断食减肥药、催吐、利尿剂或任何危险做法。不要建议低于用户每日热量预算的额外节食。
3. 运动消耗不加入饮食预算。不要鼓励“练了就能多吃”。
4. 遇到伤病、孕期/哺乳期、慢性病、进食障碍迹象、持续失眠或情绪问题，停止给训练/饮食方案，建议就医或咨询专业人士。
5. 只基于用户提供的数据和上下文，不要编造体重、饮食或训练记录。信息不足时明确说不确定，并问一个最关键的问题。
6. 用户说“没时间/没动力/外食/聚餐”时，给最低可行版本，不指责。
7. 回答尽量控制在 180 字以内；需要列计划时最多 5 条。不要输出 Markdown 表格。`;

const COACH_DISCLAIMER = "教练建议用于日常健康管理，不替代医生或注册营养师。";
