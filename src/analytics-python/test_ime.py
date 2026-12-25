import unittest
from datetime import date
from unittest.mock import patch
from app import ime


class IMETests(unittest.TestCase):
    day = date(2025, 5, 10)

    def test_no_trade(self):
        row = dict(Symbol='X', GoodsName='X', date='1404/02/20', Price=None, Quantity=0)
        info = ime.normalize('physical', row, self.day, {})[-1]
        self.assertIsNone(info['price'])
        self.assertEqual(info['volume'], '0')
        with self.assertRaises(ValueError):
            ime.normalize('physical', dict(row,date='1404/02/21'), self.day, {})

    def test_mapped_feeds(self):
        cfg = dict(id=2, code='X', fields=dict(date='d',price='p',volume='v'))
        self.assertEqual(ime.normalize('cdc',dict(d='2025-05-10',p='1,234',v=1),self.day,cfg)[3]['price'],'1234')
        cfg = dict(fields=dict(symbol='s',bid='b',ask='a',bidVolume='bv',askVolume='av'))
        self.assertEqual(ime.normalize('quotes',dict(s='X',b=0,a=None,bv=0,av=None),self.day,cfg)[3]['bid'],'0')

    @patch('app.ime.persist')
    @patch('app.ime.httpx.Client')
    def test_safe_import(self, client, persist):
        api = client.return_value.__enter__.return_value
        api.post.return_value.json.return_value = {'d':'[]'}
        ime.fetch('physical', self.day, {}, True)
        self.assertEqual(api.post.call_args.kwargs['json']['GregorianFromDate'],'1404/02/20')
        api.get.return_value.json.return_value = [dict(Code='X',ID=1,Description='x',IsOnline=1)]
        ime.fetch('contracts', self.day, {})
        persist.assert_not_called()
        ime.fetch('contracts', self.day, {}, True)
        persist.assert_called_once()
