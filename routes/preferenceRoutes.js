const express = require('express');
const { getPreferences, updatePreferences } = require('../controllers/bookController');

const preferenceRouter = express.Router();

// Works for guests too: the sort order is saved in the bb_prefs cookie
preferenceRouter.get('/', getPreferences);
preferenceRouter.put('/', updatePreferences);

module.exports = preferenceRouter;
