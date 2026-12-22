const applicationService = require('../services/transportApplicationService');
const dashboardStatsService = require('../services/dashboardStatsService');
const { validateApplicationPayload, isUuid } = require('../validators/transportValidator');

function assertValidId(id, label = 'application ID') {
  if (!isUuid(id)) {
    const err = new Error(`Invalid ${label}.`);
    err.statusCode = 400;
    throw err;
  }
}

async function getOptions(req, res, next) {
  try {
    const data = await applicationService.getTransportOptions();
    res.status(200).json({ success: true, message: 'Transport options retrieved.', data });
  } catch (error) {
    next(error);
  }
}

async function getDashboardSummary(req, res, next) {
  try {
    const data =
      req.user.role === 'ADMIN'
        ? await dashboardStatsService.getAdminTransportStats()
        : await dashboardStatsService.getApplicantTransportSummary(req.user.id);
    res.status(200).json({ success: true, message: 'Dashboard summary retrieved.', data });
  } catch (error) {
    next(error);
  }
}

async function create(req, res, next) {
  try {
    validateApplicationPayload(req.body, {
      partial: false,
      requireConfirm: Boolean(req.body.submit),
    });
    const application = await applicationService.createApplication(req.user, req.body);
    res.status(201).json({
      success: true,
      message: req.body.submit
        ? 'Transport application submitted successfully.'
        : 'Transport application draft saved.',
      data: { application },
    });
  } catch (error) {
    next(error);
  }
}

async function listMine(req, res, next) {
  try {
    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, Number.parseInt(req.query.limit, 10) || 20));
    const data = await applicationService.getMyApplications(req.user.id, {
      status: req.query.status,
      type: req.query.type,
      page,
      limit,
    });
    res.status(200).json({ success: true, message: 'Applications retrieved.', data });
  } catch (error) {
    next(error);
  }
}

async function getById(req, res, next) {
  try {
    assertValidId(req.params.id);
    const application = await applicationService.getApplicationById(req.params.id, req.user);
    res.status(200).json({ success: true, message: 'Application retrieved.', data: { application } });
  } catch (error) {
    next(error);
  }
}

async function update(req, res, next) {
  try {
    assertValidId(req.params.id);
    validateApplicationPayload(req.body, { partial: true });
    const application = await applicationService.updateApplication(req.params.id, req.user, req.body);
    res.status(200).json({ success: true, message: 'Application updated.', data: { application } });
  } catch (error) {
    next(error);
  }
}

async function submit(req, res, next) {
  try {
    assertValidId(req.params.id);
    const application = await applicationService.submitApplication(req.params.id, req.user, req.body);
    res.status(200).json({
      success: true,
      message: 'Application submitted for review.',
      data: { application },
    });
  } catch (error) {
    next(error);
  }
}

async function cancel(req, res, next) {
  try {
    assertValidId(req.params.id);
    const application = await applicationService.cancelMyApplication(
      req.params.id,
      req.user,
      req.body?.reason
    );
    res.status(200).json({ success: true, message: 'Application cancelled.', data: { application } });
  } catch (error) {
    next(error);
  }
}

async function renew(req, res, next) {
  try {
    assertValidId(req.params.id);
    validateApplicationPayload(req.body, {
      partial: false,
      requireConfirm: req.body.submit !== false,
    });
    const application = await applicationService.renewApplication(req.params.id, req.user, req.body);
    res.status(201).json({
      success: true,
      message: 'Transport renewal application submitted.',
      data: { application },
    });
  } catch (error) {
    next(error);
  }
}

async function listMyRenewals(req, res, next) {
  try {
    const data = await applicationService.getMyRenewals(req.user.id);
    res.status(200).json({ success: true, message: 'Renewal applications retrieved.', data });
  } catch (error) {
    next(error);
  }
}

// Admin handlers
async function adminList(req, res, next) {
  try {
    const data = await applicationService.listAdminApplications({
      status: req.query.status,
      applicantType: req.query.applicant_type || req.query.category,
      department: req.query.department,
      routeId: req.query.route_id,
      scheduleId: req.query.schedule_id,
      academicPeriod: req.query.academic_period,
      applicationType: req.query.application_type,
      dateFrom: req.query.date_from,
      dateTo: req.query.date_to,
      search: req.query.search,
      page: req.query.page,
      limit: req.query.limit,
    });
    res.status(200).json({ success: true, message: 'Applications retrieved.', data });
  } catch (error) {
    next(error);
  }
}

async function adminExport(req, res, next) {
  try {
    const csv = await applicationService.exportAdminApplicationsCsv({
      status: req.query.status,
      applicantType: req.query.applicant_type || req.query.category,
      department: req.query.department,
      routeId: req.query.route_id,
      scheduleId: req.query.schedule_id,
      academicPeriod: req.query.academic_period,
      dateFrom: req.query.date_from,
      dateTo: req.query.date_to,
      search: req.query.search,
    });
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="transport-applications.csv"');
    res.status(200).send(csv);
  } catch (error) {
    next(error);
  }
}

async function adminGetById(req, res, next) {
  try {
    assertValidId(req.params.id);
    const application = await applicationService.getApplicationById(req.params.id, req.user);
    res.status(200).json({ success: true, message: 'Application retrieved.', data: { application } });
  } catch (error) {
    next(error);
  }
}

async function adminMarkReview(req, res, next) {
  try {
    assertValidId(req.params.id);
    const application = await applicationService.markUnderReview(
      req.params.id,
      req.user.id,
      req.body?.admin_notes
    );
    res.status(200).json({
      success: true,
      message: 'Application marked as under review.',
      data: { application },
    });
  } catch (error) {
    next(error);
  }
}

async function adminRequestInfo(req, res, next) {
  try {
    assertValidId(req.params.id);
    const application = await applicationService.requestAdditionalInfo(
      req.params.id,
      req.user.id,
      req.body?.info_request_note || req.body?.note
    );
    res.status(200).json({
      success: true,
      message: 'Additional information requested from applicant.',
      data: { application },
    });
  } catch (error) {
    next(error);
  }
}

async function adminApprove(req, res, next) {
  try {
    assertValidId(req.params.id);
    const application = await applicationService.approveApplication(
      req.params.id,
      req.user.id,
      req.body?.admin_notes
    );
    res.status(200).json({
      success: true,
      message: 'Application approved, passenger allocated, and transport pass issued.',
      data: { application },
    });
  } catch (error) {
    next(error);
  }
}

async function adminReject(req, res, next) {
  try {
    assertValidId(req.params.id);
    const application = await applicationService.rejectApplication(req.params.id, req.user.id, {
      rejection_reason: req.body?.rejection_reason,
      admin_notes: req.body?.admin_notes,
    });
    res.status(200).json({
      success: true,
      message: 'Application rejected.',
      data: { application },
    });
  } catch (error) {
    next(error);
  }
}

async function adminWaitlist(req, res, next) {
  try {
    assertValidId(req.params.id);
    const application = await applicationService.waitlistApplication(req.params.id, req.user.id, {
      waitlist_note: req.body?.waitlist_note,
      waitlist_position: req.body?.waitlist_position,
      admin_notes: req.body?.admin_notes,
    });
    res.status(200).json({
      success: true,
      message: 'Application placed on waitlist.',
      data: { application },
    });
  } catch (error) {
    next(error);
  }
}

module.exports = {
  getOptions,
  getDashboardSummary,
  create,
  listMine,
  getById,
  update,
  submit,
  cancel,
  renew,
  listMyRenewals,
  adminList,
  adminExport,
  adminGetById,
  adminMarkReview,
  adminRequestInfo,
  adminApprove,
  adminReject,
  adminWaitlist,
};
