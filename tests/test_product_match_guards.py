import json
import runpy
import unittest
from pathlib import Path

import scraper

ROOT = Path(__file__).resolve().parents[1]
CONFIG = json.loads((ROOT / 'config.json').read_text(encoding='utf-8'))
ITEMS = {item['name']: item for item in CONFIG['items']}

# Every case here comes from a product that was displayed under the wrong
# staple, or from a correct product that must keep matching.
CASES = [
    # Tomatoes: fresh fruit only, never a sauce, paste or crushed pack.
    ('Tomatoes (עגבניות)', 'עגבניה', True),
    ('Tomatoes (עגבניות)', 'עגבניות שרי ארוז', True),
    ('Tomatoes (עגבניות)', 'עגבניה תמר אורגנית במשקל', True),
    # Magi is a fresh tomato breed, not a Maggi product.
    ('Tomatoes (עגבניות)', 'עגבניות מגי', True),
    ('Tomatoes (עגבניות)', 'מאסטר שף עגבניות חתו', False),
    ('Tomatoes (עגבניות)', 'מאסטר שף עגבניות קוב', False),
    ('Tomatoes (עגבניות)', 'קוב.עגבניות3*400סןמוריני', False),
    ('Tomatoes (עגבניות)', 'שלישיית עגבניות מרוס', False),
    ('Tomatoes (עגבניות)', 'רסק עגבניות', False),
    ('Tomatoes (עגבניות)', 'רוטב עגבניות', False),
    # Cucumbers: pickles are their own product, even when they are cheaper.
    ('Cucumbers (מלפפונים)', 'מלפפון', True),
    ('Cucumbers (מלפפונים)', 'מלפפון בייבי אריזה מ', True),
    ('Cucumbers (מלפפונים)', 'מלפפונים מיני קורניש', False),
    ('Cucumbers (מלפפונים)', 'מלפפונים קורנישונים670גר', False),
    ('Cucumbers (מלפפונים)', 'מלפפון חמוץ', False),
    ('Cucumbers (מלפפונים)', 'מלפפון כבוש', False),
    ('Cucumbers (מלפפונים)', 'ת.רחצה מלפפון750מ לה מון', False),
    # Onions: dry bulbs, not powder, soup or fried topping.
    ('Onions (בצלים)', 'בצל יבש', True),
    ('Onions (בצלים)', 'בצל סגול ובצל לבן סנ', True),
    ('Onions (בצלים)', 'בצל מטוגן', False),
    ('Onions (בצלים)', 'אבקת בצל', False),
    ('Onions (בצלים)', 'מרק בצל', False),
    ('Onions (בצלים)', 'בצל ירוק', False),
    # Meat: fresh cuts, not pastrami, shawarma or oven-ready marinade.
    ('Chicken Pargiyot (פרגיות)', 'פרגיות עוף טרי', True),
    ('Chicken Pargiyot (פרגיות)', 'סטייק פרגית עוף טרי', True),
    ('Chicken Pargiyot (פרגיות)', 'פסטרמה פרגית זוגלובק', False),
    ('Chicken Pargiyot (פרגיות)', 'שווארמה פרגית להקפצה 300', False),
    ('Chicken Pargiyot (פרגיות)', 'פרגית לתנור עם עצם', False),
    ('Ground Beef (בשר טחון)', 'בשר בקר טחון טרי', True),
    ('Ground Beef (בשר טחון)', 'בקר טחון 100% קהילות', True),
    ('Ground Beef (בשר טחון)', 'בשר טחון ביונד מיט 2', False),
    ('Ground Beef (בשר טחון)', 'כמו בשר טחון 300ג', False),
    ('Chicken Breast (חזה עוף)', 'חזה עוף טרי עטרה הרב', True),
    ('Chicken Breast (חזה עוף)', 'חזה עוף מעושן', False),
    # Produce that is really a drink, snack, cake, baby food or cleaner.
    ('Lemons (לימון)', 'לימון', True),
    ('Lemons (לימון)', 'לימון ברשת', True),
    ('Lemons (לימון)', 'קולה זירו לימון', False),
    ('Lemons (לימון)', 'נקטר לימונים ספרינג', False),
    ('Lemons (לימון)', 'ריצפז פרש לימון 2 לי', False),
    ('Lemons (לימון)', 'מטהר מגיק לימון 300', False),
    ('Lemons (לימון)', 'פיוז-טי לימון נענע 1.5', False),
    ('Apples (תפוחי עץ)', 'תפוח עץ גאלה', True),
    ('Apples (תפוחי עץ)', 'אחוה עוגה תפוח עץ 45', False),
    ('Apples (תפוחי עץ)', 'מסטיק מנטוס  תפוח עץ', False),
    ('Apples (תפוחי עץ)', 'סירופ תפוחי עץ דיאט 1 ל', False),
    ('Bananas (בננות)', 'בננה', True),
    ('Bananas (בננות)', 'פרוט & ווג אננס בננה', False),
    ('Bananas (בננות)', 'יוגטה גומי מיני בננה', False),
    ('Carrots (גזר)', 'גזר ארוז', True),
    ('Carrots (גזר)', 'חטיפי גזר', False),
    ('Carrots (גזר)', 'פריפלצת אגס גזר דלעת 120', False),
    ('Sweet Potato (בטטה)', 'בטטה', True),
    ('Sweet Potato (בטטה)', 'ציפס בטטה תומר 1 ק"ג', False),
    ('Sweet Potato (בטטה)', 'קוביות בטטה 800 ג', False),
    ('Mint (נענע)', 'נענע', True),
    ('Mint (נענע)', 'מוגז אננס נענע נורדי', False),
    ('Basil (בזיליקום)', 'בזיליקום עלים', True),
    ('Basil (בזיליקום)', 'טופו בזיליקום 300 גר', False),
    ('Basil (בזיליקום)', 'ריחן לרכב', False),
    ('Zucchini (קישואים)', 'קישוא ירוק', True),
    ('Zucchini (קישואים)', 'קישוא בטעם כבד 200גר', False),
    ('Garlic (שום)', 'שום יבש', True),
    ('Garlic (שום)', 'דורות שום צילי חריף', False),
    ('Potatoes (תפוחי אדמה)', 'תפוח אדמה לבן', True),
    ('Potatoes (תפוחי אדמה)', 'קמח תפוח אדמה', False),
    ('Pasta (פסטה)', 'ספגטי 500גר רמי לוי', True),
    ('Pasta (פסטה)', 'דלעת ספגטי', False),
    # Dairy and pantry: the product, not a pastry, drink or conditioner.
    ('Butter (חמאה)', 'חמאה תנובה 200 גרם מ', True),
    ('Butter (חמאה)', 'בצק עלים חמאה מעדנות', False),
    ('Butter (חמאה)', 'ביסקויט לקפה חמאה185רושן', False),
    ('Milk 3% (חלב 3%)', 'חלב 3% תנובה 1 ליטר', True),
    ('Milk 3% (חלב 3%)', 'משקה חלב 3%', False),
    ('Oats (שיבולת שועל)', 'שיבולת שועל עבה 500', True),
    ('Oats (שיבולת שועל)', 'אוטלי שיבולת שועל או', False),
    ('Oats (שיבולת שועל)', 'מרכך שיבולת שועל 750', False),
]


class ProductMatchGuards(unittest.TestCase):
    def test_cases(self):
        for item_name, product, expected in CASES:
            with self.subTest(item=item_name, product=product):
                item = ITEMS[item_name]
                self.assertEqual(scraper.matches_item(product, item), expected,
                                 f'{product!r} under {item_name}')

    def test_fresh_items_inherit_category_guards(self):
        for name in ('ירקות ופירות', 'בשר ועוף', 'חלב וביצים'):
            guard = scraper.GUARD_FOR_CATEGORY[name]
            self.assertTrue(CONFIG['guards'][guard], f'missing {guard} guard')
        fresh = [item for item in CONFIG['items'] if item['category'] in scraper.GUARD_FOR_CATEGORY]
        self.assertTrue(fresh)
        for item in fresh:
            terms = scraper.item_excludes(item)
            guard = scraper.GUARD_FOR_CATEGORY[item['category']]
            for term in CONFIG['guards'][guard] + CONFIG['guards']['non_food']:
                self.assertIn(term, terms, f'{item["name"]} lost the shared term {term!r}')

    def test_guard_lists_are_clean(self):
        for name, terms in CONFIG['guards'].items():
            with self.subTest(guard=name):
                self.assertTrue(all(isinstance(t, str) and t.strip() == t and t for t in terms))
                self.assertEqual(len(terms), len(set(terms)), 'duplicate term')

    def test_pickles_never_count_as_cucumbers(self):
        cucumbers = ITEMS['Cucumbers (מלפפונים)']
        for name in ('מלפפון חמוץ', 'מלפפונים חמוצים', 'מלפפון כבוש', 'קורנישונים', 'מלפפונים קורנישונים670גר'):
            with self.subTest(product=name):
                self.assertFalse(scraper.matches_item(name, cucumbers))

    def test_audit_reports_rejected_displayed_products(self):
        audit = runpy.run_path(str(ROOT / 'scripts/audit-product-matches.py'))['audit']
        payload = {'updated_at': 'test', 'items': [
            {'name': 'Cucumbers (מלפפונים)', 'matches': [
                {'product': 'מלפפון', 'store': 'a', 'price': 5.0},
                {'product': 'מלפפונים קורנישונים670גר', 'store': 'a', 'price': 1.0},
            ]},
        ]}
        self.assertEqual(audit(payload, CONFIG, strict=True), 1)
        clean = {'updated_at': 'test', 'items': [{'name': 'Cucumbers (מלפפונים)', 'matches': [
            {'product': 'מלפפון', 'store': 'a', 'price': 5.0}]}]}
        self.assertEqual(audit(clean, CONFIG, strict=True), 0)


if __name__ == '__main__':
    unittest.main()
