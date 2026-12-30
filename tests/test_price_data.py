import copy
from datetime import date
import runpy
from pathlib import Path
import unittest
from xml.etree.ElementTree import fromstring

import scraper
import refresh_carrefour
from scripts import legacy_carrefour

ROOT = Path(__file__).resolve().parents[1]
check = runpy.run_path(str(ROOT / 'scripts/check-price-data.py'))['issues']
TODAY = date(2026, 12, 17)


class SaleData(unittest.TestCase):
    def setUp(self):
        self.stores = [
            {'label': 'test feed', 'chain': 'SHUFERSAL'},
            {'label': 'test cache', 'chain': 'YAYNO_BITAN_AND_CARREFOUR', 'store_id': '116'},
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
                                       'test cache': {'kind': 'carrefour_cache', 'day': '2026-12-16', 'feed_identity': legacy_carrefour.IDENTITY}}}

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
        self.assertTrue(any('fresh verified Carrefour 116' in problem for problem in self.check_data()))

    def test_stale_carrefour_is_omitted_without_freezing_other_stores(self):
        previous = copy.deepcopy(self.data)
        self.data['price_sources']['test cache']['day'] = '2026-11-01'
        for item in self.data['items']:
            item['matches'][1]['promo'] = {'desc': 'stale promo'}
            item['trend'] = {'is_low': True, 'days': 30}
        self.data = legacy_carrefour.prepare(self.data, self.config, TODAY)
        self.assertEqual(self.check_data(previous), [])
        self.assertEqual(self.data['price_sources']['test cache'], {'kind': 'unavailable', 'day': '2026-11-01'})
        self.assertTrue(all(it['matches'] == [previous['items'][i]['matches'][0]] for i, it in enumerate(self.data['items'])))
        self.assertTrue(all('is_low' not in it['trend'] for it in self.data['items']))

    def test_missing_carrefour_source_does_not_freeze_other_stores(self):
        del self.data['price_sources']['test cache']
        self.data = legacy_carrefour.prepare(self.data, self.config, TODAY)
        self.assertEqual(self.check_data(), [])
        self.assertIsNone(self.data['price_sources']['test cache']['day'])
        self.assertEqual(len(self.data['stores']), 2)

    def test_unavailable_marker_cannot_launder_price_rows(self):
        self.data['price_sources']['test cache'] = {'kind': 'unavailable', 'day': '2026-12-02'}
        self.assertTrue(any('cannot include price or promo' in problem for problem in self.check_data()))

    def test_wrong_xml_branch_identity_cannot_enter_legacy_prices(self):
        self.data['price_sources']['test cache']['feed_identity'] = {**legacy_carrefour.IDENTITY, 'store_id': '117'}
        self.assertTrue(any('fresh verified Carrefour 116' in problem for problem in self.check_data()))
        self.data = legacy_carrefour.prepare(self.data, self.config, TODAY)
        self.assertEqual(self.check_data(), [])
        self.assertTrue(all(len(it['matches']) == 1 for it in self.data['items']))

    def test_missing_non_carrefour_source_still_blocks(self):
        del self.data['price_sources']['test feed']
        self.data['price_sources']['test cache']['day'] = '2026-11-01'
        self.data = legacy_carrefour.prepare(self.data, self.config, TODAY)
        self.assertTrue(any('test feed: no verified source date' in problem for problem in self.check_data()))

    def test_unknown_small_fraction_allowed_without_being_counted(self):
        template = {'store': 'test feed', 'sale_mode': 'weight', 'price': 8.9}
        self.items[0]['matches'] += [dict(template) for _ in range(16)]
        template['sale_mode'] = 'unknown'
        self.items[0]['matches'].append(template)
        self.assertEqual(self.check_data(), [])
        self.items[0]['matches'].append(dict(template))
        self.assertTrue(any('95%' in problem for problem in self.check_data()))

    def test_partial_store_file_publishes_with_the_items_it_kept(self):
        previous = copy.deepcopy(self.data)
        self.items[0]['matches'].pop(0)
        self.assertEqual(self.check_data(previous), [])

    def test_store_that_lost_half_its_catalog_blocks(self):
        previous = copy.deepcopy(self.data)
        for item in self.items[1:]:
            item['matches'] = [m for m in item['matches'] if m['store'] != 'test feed']
        self.assertTrue(any('fewer than half' in problem for problem in self.check_data(previous)))

    def test_snapshot_that_lost_half_its_offers_blocks(self):
        previous = copy.deepcopy(self.data)
        for item in self.items:
            item['matches'] = []
        self.assertTrue(any('half of the previous offers' in problem for problem in self.check_data(previous)))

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

    def test_pinned_ayalon_checks_filename_and_price_xml_header(self):
        s = next(x for x in scraper.config['stores'] if x['label'] == 'Rami Levy (Ayalon Bnei Brak)')
        def xml(sub, sid):
            return fromstring(f'<Root><ChainID>7290058140886</ChainID><SubChainID>{sub}</SubChainID><StoreID>{sid}</StoreID></Root>')
        date = '20261222-180010'
        right = f'PriceFull7290058140886-001-016-{date}.gz'
        wrong = right.replace('-016-', '-017-')
        self.assertTrue(scraper.expected_feed_file(s, right, xml(1, 16), 'PriceFull'))
        self.assertFalse(scraper.expected_feed_file(s, wrong, xml(1, 16), 'PriceFull'))
        self.assertFalse(scraper.expected_feed_file(s, right, xml(1, 17), 'PriceFull'))
        self.assertFalse(scraper.expected_feed_file(s, right, xml(2, 16), 'PriceFull'))
        self.assertFalse(scraper.expected_feed_file(s, right, xml(1, 16), 'PromoFull'))

    def test_old_attribution_cannot_be_preserved(self):
        s = next(x for x in scraper.config['stores'] if x['label'] == 'Rami Levy (Ayalon Bnei Brak)')
        expected = {**s['feed_identity'], 'store_id': '016'}
        prior = {'stores': [dict(s, store_id='017')],
                 'price_sources': {s['label']: {'feed_identity': expected}}}
        self.assertFalse(scraper.previous_store_is_same(prior, s))
        prior['stores'] = [s]
        self.assertTrue(scraper.previous_store_is_same(prior, s))
        prior['price_sources'][s['label']].clear()
        self.assertFalse(scraper.previous_store_is_same(prior, s))

    def test_carrefour_promos_need_a_current_explicit_datetime_interval(self):
        from datetime import datetime, timedelta
        now = datetime.now(scraper.TZ)
        def promo(code, start, end):
            return f'<Promotion><PromotionDescription>מוצר בהנחה</PromotionDescription><PromotionStartDateTime>{start}</PromotionStartDateTime><PromotionEndDateTime>{end}</PromotionEndDateTime><ItemCode>{code}</ItemCode></Promotion>'
        valid = promo('current', now - timedelta(hours=1), now + timedelta(hours=1))
        expired = promo('expired', now - timedelta(hours=2), now - timedelta(hours=1))
        undated = promo('undated', '', '')
        root = fromstring(f'<Root>{valid}{expired}{undated}</Root>')
        self.assertEqual(set(scraper.parse_promos(root, require_current_interval=True)), {'current'})

    def test_checked_in_carrefour_source_matches_recipe_and_flour(self):
        store = next(s for s in scraper.config['stores'] if s['chain'] == 'YAYNO_BITAN_AND_CARREFOUR')
        price, _promo = scraper.newest_cached_files(store)
        self.assertEqual(scraper.price_source(price, 'carrefour_cache')['kind'], 'carrefour_cache')
        results, count = refresh_carrefour.build_matches(store, scraper.read_xml(price), {})
        self.assertGreater(count, 0)
        for prefix, expected in [('Tomatoes', 'weight'), ('Onions', 'weight'), ('Eggs 12-Pack', 'count'), ('Garlic', 'count'), ('White / Bread Flour', 'count')]:
            matches = next(matches for label, matches in results.items() if label.startswith(prefix + ' ('))
            self.assertIn(expected, {m['sale_mode'] for m in matches})


class PartialStoreMerge(unittest.TestCase):
    """One thin retailer file must not blank a store's last known prices."""

    def setUp(self):
        self.saved = scraper.config
        self.store = {'label': 'test feed', 'chain': 'SHUFERSAL', 'store_id': '001'}
        self.catalog = [{'name': f'Item {n}', 'category': 'כללי'} for n in range(10)]
        scraper.config = {'stores': [self.store], 'items': self.catalog}

    def tearDown(self):
        scraper.config = self.saved

    def previous(self):
        return {'items': [{'name': item['name'], 'matches': [
            {'store': 'test feed', 'price': 5.0, 'sale_mode': 'count', 'price_updated': '2026-12-28'}]}
            for item in self.catalog]}

    def fresh(self, names):
        return {item['name']: ([{'store': 'test feed', 'price': 7.5, 'sale_mode': 'count',
                                 'price_updated': '2026-12-29'}] if item['name'] in names else [])
                for item in self.catalog}

    def test_missing_items_keep_their_last_known_price(self):
        names = [item['name'] for item in self.catalog[:6]]
        results = self.fresh(names)
        carried = scraper.merge_partial_stores(results, self.previous(), {'test feed'}, {'test feed': 6})
        self.assertEqual(carried, {'test feed': 4})
        for item in self.catalog:
            matches = results[item['name']]
            self.assertEqual(len(matches), 1)
            if item['name'] in names:
                self.assertEqual(matches[0]['price'], 7.5)
                self.assertNotIn('carried', matches[0])
            else:
                self.assertEqual(matches[0]['price'], 5.0)
                self.assertEqual(matches[0]['price_updated'], '2026-12-28')
                self.assertTrue(matches[0]['carried'])

    def test_broken_file_keeps_the_previous_snapshot_whole(self):
        results = self.fresh([item['name'] for item in self.catalog[:4]])
        processed = {'test feed'}
        carried = scraper.merge_partial_stores(results, self.previous(), processed, {'test feed': 4})
        self.assertEqual(carried, {})
        self.assertEqual(processed, set())
        self.assertTrue(all(not results[item['name']] for item in self.catalog))
        scraper.preserve_missing_stores(results, self.previous(), processed)
        self.assertTrue(all(len(results[item['name']]) == 1 and results[item['name']][0]['price'] == 5.0
                            for item in self.catalog))

    def test_full_file_needs_no_carry(self):
        names = [item['name'] for item in self.catalog]
        results = self.fresh(names)
        self.assertEqual(scraper.merge_partial_stores(results, self.previous(), {'test feed'}, {'test feed': 10}), {})
        self.assertTrue(all(len(results[item['name']]) == 1 for item in self.catalog))


if __name__ == '__main__':
    unittest.main()
