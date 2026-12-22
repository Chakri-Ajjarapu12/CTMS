const issueService = require('../services/operationalIssueService');
const { isUuid } = require('../validators/transportValidator');

function assertId(id, label = 'ID') {
  if (!isUuid(id)) {
    const err = new Error(`Invalid ${label}.`);
    err.statusCode = 400;
    throw err;
  }
}

async function reportIssue(req, res, next) {
  try {
    assertId(req.params.tripId, 'trip ID');
    const issue = await issueService.reportTripIssue(req.params.tripId, req.user.id, req.body);
    res.status(201).json({ success: true, message: 'Operational issue reported.', data: { issue } });
  } catch (err) {
    next(err);
  }
}

async function listDriverTripIssues(req, res, next) {
  try {
    assertId(req.params.tripId, 'trip ID');
    const items = await issueService.listDriverTripIssues(req.params.tripId, req.user.id);
    res.status(200).json({ success: true, message: 'Trip issues retrieved.', data: { items } });
  } catch (err) {
    next(err);
  }
}

async function adminList(req, res, next) {
  try {
    const data = await issueService.listAdminIssues({
      status: req.query.status,
      severity: req.query.severity,
      issueType: req.query.issue_type,
      page: Math.max(1, Number.parseInt(req.query.page, 10) || 1),
      limit: Math.min(100, Math.max(1, Number.parseInt(req.query.limit, 10) || 20)),
    });
    res.status(200).json({ success: true, message: 'Operational issues retrieved.', data });
  } catch (err) {
    next(err);
  }
}

async function adminGetById(req, res, next) {
  try {
    assertId(req.params.id, 'issue ID');
    const issue = await issueService.getAdminIssueById(req.params.id);
    res.status(200).json({ success: true, message: 'Operational issue retrieved.', data: { issue } });
  } catch (err) {
    next(err);
  }
}

async function adminUpdateStatus(req, res, next) {
  try {
    assertId(req.params.id, 'issue ID');
    const issue = await issueService.updateIssueStatus(req.params.id, req.user.id, req.body || {});
    res.status(200).json({ success: true, message: 'Operational issue updated.', data: { issue } });
  } catch (err) {
    next(err);
  }
}

async function dashboardSummary(req, res, next) {
  try {
    const data = await issueService.getOperationsDashboardSummary(req.user);
    res.status(200).json({ success: true, message: 'Operations summary retrieved.', data });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  reportIssue,
  listDriverTripIssues,
  adminList,
  adminGetById,
  adminUpdateStatus,
  dashboardSummary,
};
