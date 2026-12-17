import copy
from datetime import date
import runpy
from pathlib import Path
import unittest
from xml.etree.ElementTree import fromstring

import scraper
import refresh_carrefour

ROOT = Path(__file__).resolve().parents[1]
check = runpy.run_path(str(ROOT / 'scripts/check-price-data.py'))['issues']
TODAY = date(2026, 12, 17)


class SaleData(unittest.TestCase):
    def setUp(self):
        self.stores = [
            {'label': 'test feed', 'chain': 'SHUFERSAL'},
            {'label': 'test cache', 'chain': 'YAYNO_BITAN_AND_CARREFOUR'},
        ]
        self.items = []
        for name, mode in [('Tomatoes', 'weight'), ('Onions', 'weight'), ('Garlic', 'count'), ('Eggs 12-Pack', 'count')]:
            self.items.append({'name': name + ' (example)', 'matches': [
                {'store': store['label'], 'sale_mode': mode, 'price': 8.9}
                for store in self.stores
            ]})
        self.config = {'stores': self.stores, 'items': self.items}
        self.data = {'sale_mode_schema': 1, 'updated_at': '2026-12-17 09:00',
                     'stores': self.stores, 'items': self.items,
                     'price_sources': {'test feed': {'kind': 'feed', 'day': '2026-12-17'},
                                       'test cache': {'kind': 'carrefour_cache', 'day': '2026-12-02'}}}

    def check_data(self, previous=None):
        return check(self.data, self.config, TODAY, previous)

    def test_deployment_accepts_verified_shop_and_dated_cache(self):
        self.assertEqual(self.check_data(), [])

    def test_legacy_data_blocks_initial_ui_publication(self):
        del self.data['sale_mode_schema']
        self.assertIn('first price refresh', self.check_data()[0])

    def test_partial_download_without_verified_prior_source_blocks(self):
        del self.data['price_sources']['test feed']
        self.assertTrue(any('source date' in problem for problem in self.check_data()))

    def test_preserved_source_keeps_original_age(self):
        source = self.data['price_sources']['test feed']
        source['preserved'] = True
        self.assertEqual(self.check_data(), [])
        source['day'] = '2026-12-10'
        self.assertTrue(any('too old' in problem for problem in self.check_data()))

    def test_aged_cache_blocks_instead_of_accidentally_deploying(self):
        self.data['price_sources']['test cache']['day'] = '2026-11-01'
        self.assertTrue(any('too old' in problem for problem in self.check_data()))

    def test_unknown_small_fraction_allowed_without_being_counted(self):
        template = {'store': 'test feed', 'sale_mode': 'weight', 'price': 8.9}
        self.items[0]['matches'] += [dict(template) for _ in range(16)]
        template['sale_mode'] = 'unknown'
        self.items[0]['matches'].append(template)
        self.assertEqual(self.check_data(), [])
        self.items[0]['matches'].append(dict(template))
        self.assertTrue(any('95%' in problem for problem in self.check_data()))

    def test_coverage_loss_versus_previous_snapshot_blocks(self):
        previous = copy.deepcopy(self.data)
        self.items[0]['matches'].pop(0)
        self.assertTrue(any('10%' in problem for problem in self.check_data(previous)))

    def test_recipe_rejects_packs_in_place_of_weight(self):
        for tomato in self.items[0]['matches']:
            tomato['sale_mode'] = 'count'
        self.assertTrue(any('shakshuka' in problem for problem in self.check_data()))

    def test_sale_mode_does_not_depend_on_pack_size_or_normalized_price(self):
        node = fromstring('<Item><bIsWeighted>0</bIsWeighted><Quantity>1</Quantity><UnitQty>קג</UnitQty></Item>')
        self.assertEqual(scraper.sale_metadata(node), {'sale_mode': 'count', 'package_quantity': 1, 'package_unit': 'קג'})
        self.assertEqual(scraper.sale_metadata(fromstring('<Item><bIsWeighted>1</bIsWeighted></Item>')), {'sale_mode': 'weight'})
        self.assertEqual(scraper.sale_metadata(fromstring('<Item><Quantity>1</Quantity></Item>')), {'sale_mode': 'unknown'})

    def test_cap_keeps_a_store_and_modes_separate(self):
        ranked = [{'store': 'A', 'sale_mode': 'count', 'effective_unit_price': x} for x in range(15)]
        weighted = {'store': 'A', 'sale_mode': 'weight', 'effective_unit_price': 22}
        other_store = {**weighted, 'store': 'B'}
        unknown = {**weighted, 'sale_mode': 'unknown'}
        self.assertEqual(scraper.retain_matches(ranked + [weighted, other_store, unknown]), ranked + [weighted, other_store, unknown])

    def test_checked_in_carrefour_source_matches_recipe_and_flour(self):
        store = next(s for s in scraper.config['stores'] if s['chain'] == 'YAYNO_BITAN_AND_CARREFOUR')
        price, _promo = scraper.newest_cached_files(store)
        self.assertEqual(scraper.price_source(price, 'carrefour_cache')['kind'], 'carrefour_cache')
        results, count = refresh_carrefour.build_matches(store, scraper.read_xml(price), {})
        self.assertGreater(count, 0)
        for prefix, expected in [('Tomatoes', 'weight'), ('Onions', 'weight'), ('Eggs 12-Pack', 'count'), ('Garlic', 'count'), ('White / Bread Flour', 'count')]:
            matches = next(matches for label, matches in results.items() if label.startswith(prefix + ' ('))
            self.assertIn(expected, {m['sale_mode'] for m in matches})


if __name__ == '__main__':
    unittest.main()
