import React,{useEffect,useState} from 'react';
import {useResource,mutate,request} from '@osf/client/workspace/api.js';
import {Field,Select,useAction} from '@osf/client/workspace/UI.jsx';
import {Card,ConfirmDialog,EmptyState,PageHeader,Region,Toast} from '../ui/kit.jsx';

const ROLES=['EVALUATOR','OSF_ADMIN','SUPER_ADMIN','SUPPORT_INVESTIGATOR'];
const freshCriterion=()=>({name:'',description:'',maximumMarks:10,weightage:100});
export default function UsersAndRubrics(){
 const users=useResource('/admin/users'),challenges=useResource('/admin/challenges'),session=useResource('/admin/auth/session'),action=useAction();
 const [form,setForm]=useState({email:'',name:'',role:'EVALUATOR',password:''}),[challengeId,setChallengeId]=useState(''),[rubric,setRubric]=useState(null),[rubricError,setRubricError]=useState(null),[confirm,setConfirm]=useState(null),[roleEdit,setRoleEdit]=useState(null);
 useEffect(()=>{if(!challengeId){setRubric(null);return;}let live=true;setRubric(null);setRubricError(null);request(`/admin/challenges/${encodeURIComponent(challengeId)}/osf-rubric`).then(d=>{if(live)setRubric(d.rubric);}).catch(e=>{if(live)setRubricError(e);});return()=>{live=false};},[challengeId]);
 const create=()=>action.run(async()=>{await mutate('/admin/users',form);setForm({email:'',name:'',role:'EVALUATOR',password:''});users.refresh();},'Admin account created.');
 const updateRole=()=>action.run(async()=>{await mutate(`/admin/users/${encodeURIComponent(roleEdit.user.id)}/role`,{role:roleEdit.role},'PUT');setRoleEdit(null);users.refresh();},'Role updated.');
 const deactivate=()=>action.run(async()=>{await mutate(`/admin/users/${encodeURIComponent(confirm.id)}/deactivate`,{});setConfirm(null);users.refresh();},'Admin deactivated.');
 const saveRubric=()=>action.run(async()=>{await mutate(`/admin/challenges/${encodeURIComponent(challengeId)}/osf-rubric`,{criteria:rubric.criteria},'PUT');setRubric({...rubric,revision:rubric.revision+1,isDefault:false});},'Rubric saved.');
  const totalWeight = rubric ? rubric.criteria.reduce((n, c) => n + Number(c.weightage || 0), 0) : 0;
  return (
    <>
      <PageHeader title="Users and rubrics" description="Manage administrator access and challenge scoring criteria." icon="users" />
      <Toast error={action.error || rubricError} message={action.message} />
      <div className="ap-two-asymmetric ap-fill">
        <Card title="Admin users" className="ap-card-primary">
          <Region state={users}>
            {(d) =>
              d.users.length ? (
                <ul className="ap-list">
                  {d.users.map((u) => (
                    <li key={u.id}>
                      <div className="ap-grow">
                        <strong>{u.name}</strong>
                        <br />
                        <small>{u.email}</small>
                      </div>
                      <span className="ap-badge ap-info">{u.role.replaceAll('_', ' ')}</span>
                      <span className={`ap-badge ${u.accountStatus === 'ACTIVE' ? 'ap-success' : 'ap-critical'}`}>{u.accountStatus}</span>
                      {u.accountStatus === 'ACTIVE' && u.email !== session.data?.email && (
                        <span className="ap-actions">
                          <button type="button" className="ap-btn ap-btn-outline" onClick={() => setRoleEdit({ user: u, role: u.role })}>
                            Edit role
                          </button>
                          <button type="button" className="ap-btn ap-btn-danger" onClick={() => setConfirm(u)}>
                            Deactivate
                          </button>
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              ) : (
                <EmptyState title="No admin accounts" />
              )
            }
          </Region>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              create();
            }}
          >
            <h3>Create admin account</h3>
            <div className="ap-grid-2">
              <Field label="Name" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
              <Field label="Email" type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
              <Select label="Role" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })} options={ROLES.map((r) => [r, r.replaceAll('_', ' ')])} />
              <Field label="Initial password" type="password" required value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
            </div>
            <button className="ap-btn ap-btn-primary" disabled={action.busy}>
              Create admin
            </button>
          </form>
        </Card>
        <Card title="Challenge OSF rubrics" className="ap-card-primary">
          <Region state={challenges}>
            {(d) => <Select label="Challenge" value={challengeId} onChange={(e) => setChallengeId(e.target.value)} options={[['', 'Choose a challenge'], ...d.challenges.map((c) => [c._id, c.role_title])]} />}
          </Region>
          {rubricError && <p role="alert">{rubricError.message}</p>}
          {challengeId && !rubric && !rubricError && <p role="status">Loading rubric…</p>}
          {challengeId && rubric && (
            <>
              <div className="ap-card-head">
                <small>
                  Rubric revision {rubric.revision}
                  {rubric.isDefault ? ' · default rubric' : ''}
                </small>
                <span className={`ap-badge ${Math.round(totalWeight) === 100 ? 'ap-success' : 'ap-warning'}`}>
                  Total weightage: {totalWeight}%
                </span>
              </div>
              {rubric.criteria.map((c, i) => (
                <div className="ap-card ap-card-subtle" key={c.id || i}>
                  <div className="ap-grid-2">
                    <Field label="Criterion" value={c.name} onChange={(e) => setRubric({ ...rubric, criteria: rubric.criteria.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)) })} />
                    <Field label="Description" value={c.description || ''} onChange={(e) => setRubric({ ...rubric, criteria: rubric.criteria.map((x, j) => (j === i ? { ...x, description: e.target.value } : x)) })} />
                    <Field label="Maximum marks" type="number" min="0.01" value={c.maximumMarks} onChange={(e) => setRubric({ ...rubric, criteria: rubric.criteria.map((x, j) => (j === i ? { ...x, maximumMarks: Number(e.target.value) } : x)) })} />
                    <Field label="Weightage (%)" type="number" min="0.01" max="100" value={c.weightage} onChange={(e) => setRubric({ ...rubric, criteria: rubric.criteria.map((x, j) => (j === i ? { ...x, weightage: Number(e.target.value) } : x)) })} />
                  </div>
                  <button className="ap-btn ap-btn-outline" type="button" onClick={() => setRubric({ ...rubric, criteria: rubric.criteria.filter((_, j) => j !== i) })}>
                    Remove
                  </button>
                </div>
              ))}
              <div className="ap-actions">
                <button type="button" className="ap-btn ap-btn-outline" onClick={() => setRubric({ ...rubric, criteria: [...rubric.criteria, freshCriterion()] })}>
                  Add criterion
                </button>
                <button type="button" className="ap-btn ap-btn-primary" disabled={action.busy || !rubric.criteria.length} onClick={saveRubric}>
                  Save rubric
                </button>
              </div>
            </>
          )}
        </Card>
      </div>
      {confirm && (
        <ConfirmDialog title={`Deactivate ${confirm.name}?`} danger busy={action.busy} onCancel={() => setConfirm(null)} onConfirm={deactivate}>
          <p>All active sessions for this admin will be revoked.</p>
        </ConfirmDialog>
      )}
      {roleEdit && (
        <ConfirmDialog title={`Change ${roleEdit.user.name}'s role?`} busy={action.busy} onCancel={() => setRoleEdit(null)} onConfirm={updateRole}>
          <Select label="New role" value={roleEdit.role} onChange={(e) => setRoleEdit({ ...roleEdit, role: e.target.value })} options={[...new Set([...ROLES, roleEdit.user.role])].map((r) => [r, r.replaceAll('_', ' ')])} />
        </ConfirmDialog>
      )}
    </>
  );
}
